import 'package:family_mafia_app/models/game.dart';
import 'package:family_mafia_app/models/player.dart';
import 'package:family_mafia_app/services/stats/peak_year.dart';
import 'package:family_mafia_app/services/stats/player_resolver.dart';
import 'package:flutter_test/flutter_test.dart';

Game _g(int season, String name, String? day) => Game(
      seasonId: season,
      players: [name, ...List.generate(9, (i) => '_blank_$i')],
      roles: List.filled(10, 'Мирный'),
      cityWon: true,
      firstKilled: 0,
      bestMovePoints: 0,
      bestMove: const [],
      date: day == null ? null : DateTime.utc(2000 + int.parse(day.substring(0, 2)), int.parse(day.substring(3, 5)), int.parse(day.substring(6))),
    );

final _r = PlayerResolver(const [Player(id: 1, displayName: 'A', nicknames: [])]);

String _peak(List<Game> games) {
  final p = peakYears(games, _r).single;
  String d(DateTime t) => t.toIso8601String().substring(0, 10);
  return '${p.games} ${d(p.from)} ${d(p.to)}';
}

void main() {
  test('finds the busiest 365 days', () {
    expect(_peak([
      _g(1, 'A', '20-01-01'),
      _g(1, 'A', '21-03-01'), _g(1, 'A', '21-06-01'), _g(1, 'A', '22-02-28'),
      _g(1, 'A', '22-03-01'), // 365 days after 21-03-01: outside that window
    ]), '3 2021-03-01 2022-02-28');
  });

  test('an undated game takes the date of the game before it, else after it', () {
    expect(_peak([
      _g(1, 'A', null), _g(1, 'A', '21-01-01'), _g(1, 'A', null),
      _g(2, 'A', '23-01-01'),
    ]), '3 2021-01-01 2021-01-01');
  });

  test('a season with no dates is left out; blank slots are not players', () {
    final p = peakYears([_g(1, 'A', null), _g(2, 'A', '23-01-01')], _r);
    expect(p.map((e) => '${e.player.displayName} ${e.games}'), ['A 1']);
  });
}
