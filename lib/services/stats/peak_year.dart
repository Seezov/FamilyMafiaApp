import 'package:family_mafia_app/constants/season_constants.dart';
import 'package:family_mafia_app/models/game.dart';
import 'package:family_mafia_app/models/player.dart';
import 'package:family_mafia_app/services/stats/player_resolver.dart';

class PeakYear {
  final Player player;
  final int games;
  final DateTime from, to; // first and last game day inside the window

  const PeakYear(this.player, this.games, this.from, this.to);
}

/// Each player's busiest 365 days: the most rating games inside any window of
/// 365 calendar days, all time.
///
/// Older sheets leave some game days blank. Such a game takes the date of the
/// game before it in the same season (sheet order), else the one after it; a
/// season with no dates at all is left out.
List<PeakYear> peakYears(List<Game> games, PlayerResolver resolver) {
  final bySeason = <int, List<Game>>{};
  for (final g in games) {
    if (g.isRatingGame()) (bySeason[g.seasonId] ??= []).add(g);
  }

  final days = <String, (Player, List<DateTime>)>{};
  for (final MapEntry(key: season, value: list) in bySeason.entries) {
    final firstKnown = list.map((g) => g.date).whereType<DateTime>().firstOrNull;
    if (firstKnown == null) continue;
    var last = firstKnown;
    final excluded = kExcludedPlayers[season] ?? const <String>[];
    for (final g in list) {
      last = g.date ?? last;
      for (final raw in g.players) {
        if (raw.startsWith('_blank_') || excluded.contains(raw)) continue;
        final player = resolver.resolve(raw);
        (days[personKey(player)] ??= (player, [])).$2.add(last);
      }
    }
  }

  final out = <PeakYear>[];
  for (final (player, d) in days.values) {
    d.sort();
    PeakYear? best;
    var i = 0;
    for (var j = 0; j < d.length; j++) {
      while (d[j].difference(d[i]).inDays >= 365) {
        i++;
      }
      final n = j - i + 1;
      if (best == null || n > best.games) best = PeakYear(player, n, d[i], d[j]);
    }
    out.add(best!);
  }
  return out
    ..sort((a, b) {
      final c = b.games.compareTo(a.games);
      return c != 0 ? c : a.player.displayName.compareTo(b.player.displayName);
    });
}
