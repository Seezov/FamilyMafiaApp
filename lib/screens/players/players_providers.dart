import 'package:family_mafia_app/enums/game_limit_rule.dart';
import 'package:family_mafia_app/enums/role.dart';
import 'package:family_mafia_app/models/best_moves.dart';
import 'package:family_mafia_app/models/player.dart';
import 'package:family_mafia_app/models/player_accomplishments.dart';
import 'package:family_mafia_app/providers/app_providers.dart';
import 'package:family_mafia_app/repositories/games_repository.dart';
import 'package:family_mafia_app/repositories/players_repository.dart';
import 'package:family_mafia_app/repositories/rating_repository.dart';
import 'package:family_mafia_app/repositories/role_percentiles_repository.dart';
import 'package:family_mafia_app/repositories/season_repository.dart';
import 'package:family_mafia_app/services/stats/accomplishments.dart';
import 'package:family_mafia_app/services/stats/player_leagues.dart';
import 'package:family_mafia_app/services/stats/player_resolver.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

final playerSearchQueryProvider = StateProvider<String>((ref) => '');

/// All-time game count + win rate per player for PlayersScreen grid cards.
final playerStatsMapProvider = Provider<Map<String, ({int games, double winRate})>>((ref) {
  final allStats = ref.watch(ratingRepositoryProvider);
  final aggregated = <String, ({int totalGames, int totalWins})>{};

  for (final seasonStats in allStats.values) {
    for (final ps in seasonStats) {
      final prev = aggregated[ps.player.displayName];
      final games = ps.gamesPlayed;
      final wins = ps.wins;
      if (prev != null) {
        aggregated[ps.player.displayName] = (totalGames: prev.totalGames + games, totalWins: prev.totalWins + wins);
      } else {
        aggregated[ps.player.displayName] = (totalGames: games, totalWins: wins);
      }
    }
  }

  return aggregated.map((name, v) => MapEntry(
    name,
    (games: v.totalGames, winRate: v.totalGames > 0 ? v.totalWins / v.totalGames : 0.0),
  ));
});

typedef SeasonEntry = ({int seasonId, int games});
typedef SeasonGamesEntry = ({String name, List<SeasonEntry> seasonData});

/// For each player: their display name + (seasonId → game count) pairs,
/// sorted by total game count descending.
/// Aggregated from pre-computed RatingPlayerStats (no raw game scan).
final seasonGamesProvider = Provider<List<SeasonGamesEntry>>((ref) {
  final players = ref.watch(playersRepositoryProvider);
  final allRatings = ref.watch(ratingRepositoryProvider);

  final result = players.map((player) {
    final seasonData = <SeasonEntry>[];
    for (final entry in allRatings.entries) {
      final stats = entry.value
          .where((r) => r.player.id == player.id)
          .firstOrNull;
      if (stats != null && stats.gamesPlayed > 0) {
        seasonData.add((seasonId: entry.key, games: stats.gamesPlayed));
      }
    }
    seasonData.sort((a, b) => a.seasonId.compareTo(b.seasonId));
    return (name: player.displayName, seasonData: seasonData);
  }).toList();

  result.sort((a, b) {
    final totalA = a.seasonData.fold(0, (s, e) => s + e.games);
    final totalB = b.seasonData.fold(0, (s, e) => s + e.games);
    return totalB.compareTo(totalA);
  });

  return result;
});

const _invalidNames = {'.', '..', '/'};

/// All players sorted by total games descending,
/// excluding those with empty nicknames lists or invalid display names.
final playersListProvider = Provider<List<Player>>((ref) {
  final players = ref.watch(playersRepositoryProvider);
  final entries = ref.watch(seasonGamesProvider);
  final totals = {
    for (final e in entries)
      e.name: e.seasonData.fold(0, (s, x) => s + x.games)
  };
  return (players
        .where((p) =>
            p.displayName.trim().isNotEmpty &&
            !(p.nicknames != null && p.nicknames!.isEmpty) &&
            !_invalidNames.contains(p.displayName))
        .toList())
      ..sort((a, b) =>
          (totals[b.displayName] ?? 0).compareTo(totals[a.displayName] ?? 0));
});

/// Players filtered by the current search query.
final filteredPlayersProvider = Provider<List<Player>>((ref) {
  final players = ref.watch(playersListProvider);
  final query = ref.watch(playerSearchQueryProvider).toLowerCase().trim();
  if (query.isEmpty) return players;
  return players
      .where((p) => p.displayName.toLowerCase().contains(query))
      .toList();
});

/// Seasons still being played today (see [seasonInProgress]). A top-3 season
/// whose final threshold an admin has set (`config/club.gameLimits`, /debug/)
/// is closed, even before its quarter ends.
final seasonsInProgressProvider = Provider<Set<int>>((ref) {
  final dates = <int, List<DateTime>>{};
  for (final g in ref.watch(gamesRepositoryProvider)) {
    if (g.date != null) (dates[g.seasonId] ??= []).add(g.date!);
  }
  final closed = {
    for (final c in ref.watch(loadedSeasonConfigsProvider))
      if (c.gameLimitRule == GameLimitRule.top3 && c.gameLimitSet) c.id,
  };
  final now = ref.watch(clockProvider)();
  return {
    for (final e in dates.entries)
      if (!closed.contains(e.key) && seasonInProgress(e.value, now: now)) e.key,
  };
});

/// Counts all-time accomplishments (placements + awards) for a given player.
final playerAccomplishmentsProvider =
    Provider.family<PlayerAccomplishments, Player>((ref, player) {
  return computeAccomplishments(
    player,
    ref.watch(seasonRepositoryProvider),
    ref.watch(loadedSeasonConfigsProvider),
    ref.watch(tournamentsProvider),
    PlayerResolver(ref.watch(playersRepositoryProvider)),
    inProgress: ref.watch(seasonsInProgressProvider),
  );
});

/// Games-played count per role for a player, aggregated from pre-computed
/// RatingPlayerStats across all seasons.
final playerRoleGamesProvider =
    Provider.family<Map<String, int>, Player>((ref, player) {
  final allRatings = ref.watch(ratingRepositoryProvider);
  final Map<String, int> result = {};
  for (final seasonStats in allRatings.values) {
    final stats =
        seasonStats.where((r) => r.player.id == player.id).firstOrNull;
    if (stats == null) continue;
    for (final (roleValue, count) in stats.gamesForRole) {
      result[roleValue] = (result[roleValue] ?? 0) + count;
    }
  }
  return result;
});

/// Percentile rank ("Top X%") per role for a player — precomputed during app load.
/// Returns null for a role if the player has < 10 games in that role or < 140 total games.
final roleWinRatePercentilesProvider =
    Provider.family<Map<Role, double?>, Player>((ref, player) {
  final cache = ref.watch(rolePercentilesRepositoryProvider);
  return cache[player.id] ?? {for (final role in Role.values) role: null};
});

/// Win count per role for a player, aggregated from pre-computed
/// RatingPlayerStats across all seasons.
final playerRoleWinsProvider =
    Provider.family<Map<String, int>, Player>((ref, player) {
  final allRatings = ref.watch(ratingRepositoryProvider);
  final Map<String, int> result = {};
  for (final seasonStats in allRatings.values) {
    final stats =
        seasonStats.where((r) => r.player.id == player.id).firstOrNull;
    if (stats == null) continue;
    for (final (roleValue, wins) in stats.winByRole) {
      result[roleValue] = (result[roleValue] ?? 0) + wins;
    }
  }
  return result;
});

/// First-kill totals for a player (civ/sheriff only), aggregated from
/// pre-computed RatingPlayerStats across all seasons.
final playerFirstKillProvider =
    Provider.family<({int total, int cityLost, int civSherGames}), Player>(
        (ref, player) {
  final allRatings = ref.watch(ratingRepositoryProvider);
  int total = 0;
  int cityLost = 0;
  int civSherGames = 0;
  for (final seasonStats in allRatings.values) {
    final stats =
        seasonStats.where((r) => r.player.id == player.id).firstOrNull;
    if (stats == null) continue;
    total += stats.firstKilled;
    cityLost += stats.firstKilledCityLost;
    for (final (roleValue, count) in stats.gamesForRole) {
      final role = Role.findByValue(roleValue);
      if (role != null && !role.isBlack) civSherGames += count;
    }
  }
  return (total: total, cityLost: cityLost, civSherGames: civSherGames);
});

/// Rating coefficient for the player's most recent season (highest seasonId
/// with data). Returns null if no season data is available.
final latestSeasonRatingProvider =
    Provider.family<double?, Player>((ref, player) {
  final allRatings = ref.watch(ratingRepositoryProvider);
  int? latestSeason;
  double? latestRating;
  for (final entry in allRatings.entries) {
    final stats =
        entry.value.where((r) => r.player.id == player.id).firstOrNull;
    if (stats == null || stats.gamesPlayed == 0) continue;
    if (latestSeason == null || entry.key > latestSeason) {
      latestSeason = entry.key;
      latestRating = stats.ratingCoefficient;
    }
  }
  return latestRating;
});

/// Best-move breakdown for a player: how many times first-killed, and how many
/// of those nominations found 0/1/2/3 black cards.
final playerBestMovesProvider =
    Provider.family<BestMoves, Player>((ref, player) {
  final games = ref.watch(gamesRepositoryProvider);
  int firstKilledCount = 0;
  int zero = 0, one = 0, two = 0, three = 0;

  for (final game in games) {
    if (!game.isRatingGame() || !game.isNormalGame()) continue;
    if (game.bestMove.isEmpty || game.bestMove.every((s) => s == 0)) continue;

    final names = player.nicknames ?? [player.displayName];
    String? playerName;
    for (final n in names) {
      if (game.players.contains(n)) {
        playerName = n;
        break;
      }
    }
    if (playerName == null) continue;
    if (!game.isFirstKilled(playerName)) continue;
    final role = Role.findByValue(game.getPlayerRole(playerName));
    if (role == null || role.isBlack) continue;

    firstKilledCount++;
    int blacks = 0;
    for (final slot in game.bestMove) {
      if (slot == 0) continue;
      final idx = slot - 1;
      if (idx < 0 || idx >= game.roles.length) continue;
      if (Role.findByValue(game.roles[idx])?.isBlack == true) blacks++;
    }
    switch (blacks) {
      case 0:
        zero++;
      case 1:
        one++;
      case 2:
        two++;
      case 3:
        three++;
    }
  }

  return BestMoves(
    player: player.displayName,
    isFirstKilled: firstKilledCount,
    zeroBlacks: zero,
    oneBlack: one,
    twoBlacks: two,
    threeBlacks: three,
  );
});

/// Опорна п'ятірка (ОП) of a player who was killed first: how many times they
/// named it, how many of their black and red calls were right, and the average
/// ОП points, plus calls and hits per named player (raw sheet names).
/// Signed slots: positive = called red, negative = called black.
typedef CallCount = ({int calls, int hits});
typedef SupportFiveStats = ({
  int games,
  int blackCalls,
  int blackHits,
  int redCalls,
  int redHits,
  double points,
  Map<String, CallCount> blackBy,
  Map<String, CallCount> redBy,
});

final playerSupportFiveProvider =
    Provider.family<SupportFiveStats, Player>((ref, player) {
  final games = ref.watch(gamesRepositoryProvider);
  final names = player.nicknames ?? [player.displayName];
  var n = 0, blackCalls = 0, blackHits = 0, redCalls = 0, redHits = 0;
  var points = 0.0;
  final blackBy = <String, CallCount>{}, redBy = <String, CallCount>{};
  void count(Map<String, CallCount> by, String name, bool hit) {
    final c = by[name] ?? (calls: 0, hits: 0);
    by[name] = (calls: c.calls + 1, hits: c.hits + (hit ? 1 : 0));
  }

  for (final game in games) {
    if (!game.isRatingGame() || !game.isNormalGame()) continue;
    final five = game.supportFive?.where((s) => s != 0).toList() ?? const [];
    if (five.isEmpty) continue;
    final name = names.where(game.players.contains).firstOrNull;
    if (name == null || !game.isFirstKilled(name)) continue;
    if (Role.findByValue(game.getPlayerRole(name))?.isBlack ?? true) continue;
    bool isBlack(int slot) {
      final i = slot.abs() - 1;
      return i >= 0 &&
          i < game.roles.length &&
          Role.findByValue(game.roles[i])?.isBlack == true;
    }

    n++;
    points += game.bestMovePoints;
    for (final s in five) {
      final hit = s < 0 ? isBlack(s) : !isBlack(s);
      if (s < 0) {
        blackCalls++;
        if (hit) blackHits++;
      } else {
        redCalls++;
        if (hit) redHits++;
      }
      final i = s.abs() - 1;
      if (i < game.players.length && !game.players[i].startsWith('_blank_')) {
        count(s < 0 ? blackBy : redBy, game.players[i], hit);
      }
    }
  }
  return (
    games: n,
    blackCalls: blackCalls,
    blackHits: blackHits,
    redCalls: redCalls,
    redHits: redHits,
    points: points,
    blackBy: blackBy,
    redBy: redBy,
  );
});

/// Protocols a killed red player left: how many, how many of their black and
/// red colour calls were right, and calls and hits per named player (raw sheet
/// names). Only the colours count, not protocol points or sheriff versions.
typedef ProtocolStats = ({
  int protocols,
  int blackCalls,
  int blackHits,
  int redCalls,
  int redHits,
  Map<String, CallCount> blackBy,
  Map<String, CallCount> redBy,
});

final playerProtocolProvider =
    Provider.family<ProtocolStats, Player>((ref, player) {
  final games = ref.watch(gamesRepositoryProvider);
  final names = player.nicknames ?? [player.displayName];
  var n = 0, blackCalls = 0, blackHits = 0, redCalls = 0, redHits = 0;
  final blackBy = <String, CallCount>{}, redBy = <String, CallCount>{};
  void count(Map<String, CallCount> by, String name, bool hit) {
    final c = by[name] ?? (calls: 0, hits: 0);
    by[name] = (calls: c.calls + 1, hits: c.hits + (hit ? 1 : 0));
  }

  for (final game in games) {
    if (!game.isRatingGame() || !game.isNormalGame()) continue;
    if (game.protocol == null) continue;
    final name = names.where(game.players.contains).firstOrNull;
    if (name == null) continue;
    final slot = game.players.indexOf(name) + 1;
    final entry = game.getProtocolEntryForSlot(slot);
    if (entry == null) continue;
    if (Role.findByValue(game.getPlayerRole(name))?.isBlack ?? true) continue;
    Role? roleAt(int slot) {
      final i = slot.abs() - 1;
      return i >= 0 && i < game.roles.length ? Role.findByValue(game.roles[i]) : null;
    }

    final guesses = entry.colorGuesses.where((g) => g != 0).toList();
    if (guesses.isEmpty) continue;
    n++;
    for (final g in guesses) {
      final black = roleAt(g)?.isBlack == true;
      final hit = g < 0 ? black : !black;
      if (g < 0) {
        blackCalls++;
        if (hit) blackHits++;
      } else {
        redCalls++;
        if (hit) redHits++;
      }
      final i = g.abs() - 1;
      if (i < game.players.length && !game.players[i].startsWith('_blank_')) {
        count(g < 0 ? blackBy : redBy, game.players[i], hit);
      }
    }
  }
  return (
    protocols: n,
    blackCalls: blackCalls,
    blackHits: blackHits,
    redCalls: redCalls,
    redHits: redHits,
    blackBy: blackBy,
    redBy: redBy,
  );
});

/// Per-season league classification for a player, one entry per loaded
/// season config.
final playerLeaguesProvider =
    Provider.family<Map<int, SeasonLeague>, Player>((ref, player) => leaguesForPlayer(
          player,
          ref.watch(ratingRepositoryProvider),
          [...ref.watch(loadedSeasonConfigsProvider)]..sort((a, b) => a.id.compareTo(b.id)),
        ));
