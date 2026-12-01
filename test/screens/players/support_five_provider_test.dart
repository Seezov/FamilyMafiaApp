import 'package:family_mafia_app/models/game.dart';
import 'package:family_mafia_app/models/player.dart';
import 'package:family_mafia_app/repositories/games_repository.dart';
import 'package:family_mafia_app/screens/players/players_providers.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';

const _roles = ['Мирный', 'Мафия', 'Мафия', 'Шериф', 'Дон', 'Мирный', 'Мирный', 'Мирный', 'Мирный', 'Мирный'];
const _players = ['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H', 'I', 'J'];

Game _game({required int firstKilled, List<int>? five, double points = 0, bool? cityWon = true}) => Game(
      seasonId: 31,
      players: _players,
      roles: _roles,
      cityWon: cityWon,
      firstKilled: firstKilled,
      bestMovePoints: points,
      bestMove: const [],
      supportFive: five,
    );

void main() {
  SupportFiveStats statsFor(String name, List<Game> games) {
    final c = ProviderContainer();
    addTearDown(c.dispose);
    c.read(gamesRepositoryProvider.notifier).addGames(games);
    return c.read(playerSupportFiveProvider(Player(id: 1, displayName: name)));
  }

  test('counts black and red calls of the first-killed player and averages ОП', () {
    final s = statsFor('A', [
      // A killed first: black 2 ✓, 3 ✓, 6 ✗; red 4 ✓, 5 ✗ (Дон).
      _game(firstKilled: 1, five: [-2, -3, -6, 4, 5], points: 0.4),
      // A killed first: black 5 ✓.
      _game(firstKilled: 1, five: [-5], points: 0.2),
    ]);
    expect(s.games, 2);
    expect((s.blackCalls, s.blackHits), (4, 3));
    expect((s.redCalls, s.redHits), (2, 1));
    expect(s.points, closeTo(0.6, 1e-9));
    expect(s.blackBy, {
      'B': (calls: 1, hits: 1), 'C': (calls: 1, hits: 1),
      'F': (calls: 1, hits: 0), 'E': (calls: 1, hits: 1),
    });
    expect(s.redBy, {'D': (calls: 1, hits: 1), 'E': (calls: 1, hits: 0)});
  });

  test('skips games without ОП, games where someone else was killed first, unrated games and black first-killed', () {
    final s = statsFor('A', [
      _game(firstKilled: 1),
      _game(firstKilled: 6, five: [-2]),
      _game(firstKilled: 1, five: [-2], cityWon: null),
    ]);
    expect(s.games, 0);
    expect(statsFor('B', [_game(firstKilled: 2, five: [-3])]).games, 0);
  });
}
