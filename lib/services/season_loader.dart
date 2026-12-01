import 'dart:convert';
import 'dart:math';

import 'package:family_mafia_app/constants/season_constants.dart';
import 'package:family_mafia_app/enums/game_limit_rule.dart';
import 'package:family_mafia_app/enums/game_values.dart';
import 'package:family_mafia_app/enums/role.dart';
import 'package:family_mafia_app/extensions/list_extensions.dart';
import 'package:family_mafia_app/models/game.dart';
import 'package:family_mafia_app/models/games_data_season.dart';
import 'package:family_mafia_app/models/protocol_entry.dart';
import 'package:family_mafia_app/models/player.dart';
import 'package:family_mafia_app/models/rating_player_stats.dart';
import 'package:family_mafia_app/models/season_config.dart';
import 'package:family_mafia_app/models/season_stats.dart';
import 'package:family_mafia_app/repositories/games_repository.dart';
import 'package:family_mafia_app/repositories/players_repository.dart';
import 'package:family_mafia_app/repositories/rating_repository.dart';
import 'package:family_mafia_app/repositories/role_percentiles_repository.dart';
import 'package:family_mafia_app/repositories/season_repository.dart';
import 'package:family_mafia_app/services/firestore_games.dart';
import 'package:family_mafia_app/services/rating_formulas.dart';
import 'package:family_mafia_app/services/sheet_game_extras.dart';
import 'package:family_mafia_app/services/stats/game_points.dart';
import 'package:family_mafia_app/services/stats/player_resolver.dart';
import 'package:family_mafia_app/services/stats/season_extra_stats.dart' show redGames;
import 'package:family_mafia_app/services/stats/threshold.dart';
import 'package:flutter/foundation.dart';

part 'src/isolate_io.dart';
part 'src/isolate_functions.dart';
part 'src/data_filtering.dart';
part 'src/game_parsing.dart';
part 'src/player_rating.dart';
part 'src/season_stats.dart';
part 'src/percentiles.dart';

/// Parses one season's raw JSON rows into games, including non-rating ones.
@visibleForTesting
List<Game> parseSeasonGamesForTest(
        int seasonId, List<Map<String, dynamic>> raw) =>
    _getGamesDataSeason(
      seasonId,
      raw
          .map(GamesDataSeason.fromJson)
          .where((d) => _filterRawData(d, seasonId))
          .toList(),
    );

/// Parses one season's JSON string (sheet rows or a firestore snapshot).
@visibleForTesting
List<Game> parseSeasonJsonForTest(int seasonId, String json) =>
    _parseSeasonGames(seasonId, json);

/// Every game of a season as the site's game browser shows it: rating and
/// non-rating, by the club's rules, names made canonical, comments attached.
List<Game> browserGames(int seasonId, String json, PlayerResolver resolver) =>
    _canonicalNames(_parseSeasonGames(seasonId, json), resolver);

/// Per-player rating rows of one season, computed the same way the app does.
@visibleForTesting
List<RatingPlayerStats> seasonRatingsForTest(
        SeasonMeta meta, String playersJson, String seasonJson) =>
    _computePartialData(_LoadInput(playersJson, [seasonJson], [meta]))
        .ratingsBySeason[meta.id]!;

/// [meta]'s standings in display order, as the season screen ranks them.
List<RatingPlayerStats> seasonStandingsForTest(
        SeasonMeta meta, String playersJson, String seasonJson) =>
    _computePartialData(_LoadInput(playersJson, [seasonJson], [meta]))
        .statsBySeason[meta.id]!
        .playerStats;

/// The isolate's view of [c]; [now] decides whether a top3 season is live.
SeasonMeta seasonMetaFor(SeasonConfig c, DateTime now) => SeasonMeta(
    c.id, c.gameLimit, c.gamesMultiplier,
    rule: c.gameLimitRule, gameLimitSet: c.gameLimitSet, now: now);

// ── Service ─────────────────────────────────────────────────────────────────

class SeasonLoaderService {
  final PlayersRepository _playersRepo;
  final GamesRepository _gamesRepo;
  final RatingRepository _ratingRepo;
  final SeasonRepository _seasonRepo;
  final RolePercentilesRepository _rolePercRepo;

  SeasonLoaderService(
    this._playersRepo,
    this._gamesRepo,
    this._ratingRepo,
    this._seasonRepo,
    this._rolePercRepo,
  );

  /// Each loaded season's effective threshold (see [effectiveThreshold]).
  final Map<int, SeasonThreshold> thresholds = {};

  /// [configs] with the thresholds this loader resolved.
  List<SeasonConfig> applyThresholds(List<SeasonConfig> configs) => [
        for (final c in configs)
          if (thresholds[c.id] case final t?) c.withThreshold(t) else c,
      ];

  /// [configs] describes every season to load. [playersJson] is the raw
  /// players.json content. [seasonJsons] is parallel to [configs] — the raw
  /// JSON string for each season (already loaded from bundled assets or remote).
  Future<void> loadAll({
    required List<SeasonMeta> metas,
    required String playersJson,
    required List<String> seasonJsons,
  }) async {
    // All CPU work in a background isolate
    final out = await compute(
      _computeAllData,
      _LoadInput(playersJson, seasonJsons, metas),
    );

    // Populate repositories on the main thread
    _playersRepo.addPlayers(out.players);
    _gamesRepo.addGames(out.allGames);
    for (final entry in out.ratingsBySeason.entries) {
      _ratingRepo.addRatings(entry.key, entry.value);
    }
    for (final entry in out.statsBySeason.entries) {
      _seasonRepo.addSeason(entry.key, entry.value);
    }
    _rolePercRepo.setPercentiles(out.percentiles);
    thresholds.addAll(out.thresholds);
  }

  /// Incremental load: computes ratings for the given seasons without percentiles.
  /// Can be called multiple times to add more seasons to the repositories.
  Future<List<Game>> loadSeasons({
    required List<SeasonMeta> metas,
    required String playersJson,
    required List<String> seasonJsons,
  }) async {
    final out = await compute(
      _computePartialData,
      _LoadInput(playersJson, seasonJsons, metas),
    );

    _playersRepo.addPlayers(out.players);
    _gamesRepo.addGames(out.allGames);
    for (final entry in out.ratingsBySeason.entries) {
      _ratingRepo.addRatings(entry.key, entry.value);
    }
    for (final entry in out.statsBySeason.entries) {
      _seasonRepo.addSeason(entry.key, entry.value);
    }
    thresholds.addAll(out.thresholds);
    return out.allGames;
  }

  /// Same result as one [loadSeasons] call with all of [metas], but one call
  /// per season with [yieldBetween] awaited after each, so the UI can paint.
  /// For the web, where `compute()` runs on the UI thread: one batched call
  /// freezes the page until every season is parsed.
  ///
  /// Equivalent because every season is computed independently (the only
  /// shared input is [playersJson]), games are appended in the same order,
  /// ratings and stats are keyed by season id, and players are set once.
  Future<void> loadSeasonsOneByOne({
    required List<SeasonMeta> metas,
    required String playersJson,
    required List<String> seasonJsons,
    required Future<void> Function() yieldBetween,
  }) async {
    for (var i = 0; i < metas.length; i++) {
      await loadSeasons(
        metas: [metas[i]],
        playersJson: playersJson,
        seasonJsons: [seasonJsons[i]],
      );
      await yieldBetween();
    }
  }

  /// Recomputes role percentiles from already-parsed [players] and [games]
  /// (the repositories' contents). Call after all seasons are loaded.
  Future<void> recomputePercentiles({
    required List<Player> players,
    required List<Game> games,
  }) async {
    final percentiles = await compute(
      _computePercentilesOnly,
      (players, games),
    );
    _rolePercRepo.setPercentiles(percentiles);
  }
}
