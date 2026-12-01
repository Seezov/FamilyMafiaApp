import 'package:family_mafia_app/models/game.dart';
import 'package:family_mafia_app/models/player.dart';
import 'package:family_mafia_app/models/protocol_entry.dart';
import 'package:family_mafia_app/repositories/games_repository.dart';
import 'package:family_mafia_app/screens/players/players_providers.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';

const _roles = ['Мирный', 'Мафия', 'Мафия', 'Шериф', 'Дон', 'Мирный', 'Мирный', 'Мирный', 'Мирный', 'Мирный'];
const _players = ['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H', 'I', 'J'];

Game _game(List<ProtocolEntry>? protocol, {bool? cityWon = true}) => Game(
      seasonId: 31,
      players: _players,
      roles: _roles,
      cityWon: cityWon,
      firstKilled: 1,
      bestMovePoints: 0,
      bestMove: const [],
      protocol: protocol,
    );

void main() {
  ProtocolStats statsFor(String name, List<Game> games) {
    final c = ProviderContainer();
    addTearDown(c.dispose);
    c.read(gamesRepositoryProvider.notifier).addGames(games);
    return c.read(playerProtocolProvider(Player(id: 1, displayName: name)));
  }

  test('counts the colour calls in the protocols a red player left', () {
    final s = statsFor('A', [
      // A (slot 1) killed: black 2 ✓, black 6 ✗, red 4 ✓; another protocol by F is not A's.
      _game([
        const ProtocolEntry(killedSlot: 1, colorGuesses: [-2, -6, 4]),
        const ProtocolEntry(killedSlot: 6, colorGuesses: [-3]),
      ]),
      // A killed again: red 5 ✗ (Дон).
      _game([const ProtocolEntry(killedSlot: 1, colorGuesses: [5])]),
    ]);
    expect(s.protocols, 2);
    expect((s.blackCalls, s.blackHits), (2, 1));
    expect((s.redCalls, s.redHits), (2, 1));
    expect(s.blackBy, {'B': (calls: 1, hits: 1), 'F': (calls: 1, hits: 0)});
    expect(s.redBy, {'D': (calls: 1, hits: 1), 'E': (calls: 1, hits: 0)});
  });

  test('skips empty protocols, unrated games and black players', () {
    expect(statsFor('A', [
      _game([const ProtocolEntry(killedSlot: 1)]),
      _game([const ProtocolEntry(killedSlot: 1, colorGuesses: [-2])], cityWon: null),
    ]).protocols, 0);
    expect(statsFor('B', [_game([const ProtocolEntry(killedSlot: 2, colorGuesses: [-3])])]).protocols, 0);
  });
}
