import 'dart:io';

import 'package:family_mafia_app/repositories/games_repository.dart';
import 'package:family_mafia_app/repositories/players_repository.dart';
import 'package:family_mafia_app/repositories/rating_repository.dart';
import 'package:family_mafia_app/repositories/role_percentiles_repository.dart';
import 'package:family_mafia_app/repositories/season_repository.dart';
import 'package:family_mafia_app/services/season_loader.dart';
import 'package:family_mafia_app/services/stats/season_extra_stats.dart';
import 'package:flutter_test/flutter_test.dart';

void main() {
  // «Найчастіше вбитий» ranks by the share of red games killed first. In season 19 the count leader
  // (Don`Tright, 28 of 133 red games) is not the share leader (Braun, 22 of 43).
  test('most killed is ranked by share of red games, not by count', () async {
    final players = PlayersRepository();
    final seasons = SeasonRepository();
    await SeasonLoaderService(players, GamesRepository(), RatingRepository(), seasons, RolePercentilesRepository())
        .loadSeasons(
      metas: const [SeasonMeta(19, 60, 0.0)],
      playersJson: File('assets/raw/players.json').readAsStringSync(),
      seasonJsons: [File('assets/raw/season19.json').readAsStringSync()],
    );
    final s = seasons.state[19]!;
    final byId = {for (final p in s.playerStats) p.player.id: p};
    final ranked = s.mostKilledRanking.map((id) => byId[id]!).toList();

    expect(ranked.first.player.displayName, 'Braun');
    for (var i = 1; i < ranked.length; i++) {
      expect(ranked[i].percentOfDeath, lessThanOrEqualTo(ranked[i - 1].percentOfDeath));
    }
    final mostKills = s.playerStats.where((p) => p.gamesPlayed >= 60).reduce((a, b) => b.firstKilled > a.firstKilled ? b : a);
    expect(mostKills.firstKilled, greaterThan(ranked.first.firstKilled));
    expect(redGames(mostKills), greaterThan(redGames(ranked.first)));
  });
}
