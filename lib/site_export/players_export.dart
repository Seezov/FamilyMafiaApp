import 'package:family_mafia_app/enums/role.dart';
import 'package:family_mafia_app/models/player.dart';
import 'package:family_mafia_app/models/player_accomplishments.dart';
import 'package:family_mafia_app/models/tournament.dart';
import 'package:family_mafia_app/screens/home/home_providers.dart';
import 'package:family_mafia_app/screens/players/players_providers.dart';
import 'package:family_mafia_app/services/stats/player_resolver.dart';
import 'package:family_mafia_app/services/stats/player_leagues.dart';
import 'package:family_mafia_app/site_export/export_context.dart';
import 'package:family_mafia_app/site_export/formats.dart';
import 'package:family_mafia_app/site_export/site_table.dart';

/// Profile order of the role bars (`role_distribution_section.dart`).
const _profileRoleOrder = [Role.civilian, Role.mafia, Role.sheriff, Role.don];

Map<String, Object?> _summary(ExportContext x, Player p) {
  final stats = x.read(playerStatsMapProvider)[p.displayName];
  final seasons = x
          .read(seasonGamesProvider)
          .where((e) => e.name == p.displayName)
          .firstOrNull
          ?.seasonData
          .length ??
      0;
  return {
    'id': p.id,
    'slug': x.slugs[p.id],
    'name': p.displayName,
    // Every spelling that resolves to this player, for the profile matcher.
    'aliases': {for (final n in [p.displayName, ...?p.nicknames]) n.trim().toLowerCase()}.toList(),
    'initials': initials(p.displayName),
    'games': stats?.games ?? 0,
    'winRate': stats?.winRate ?? 0.0,
    'seasons': seasons,
    'latestRating': x.read(latestSeasonRatingProvider(p)),
  };
}

/// The Players tab.
Map<String, Object?> playersJson(ExportContext x) {
  final summaries = [for (final p in x.players) _summary(x, p)];
  return {
    'players': summaries,
    'table': SiteTable(
      showRank: true,
      sortColumn: 1,
      columns: const [
        SiteColumn('Гравець', numeric: false),
        SiteColumn('Ігри'),
        SiteColumn('WR'),
        SiteColumn('Сезони'),
      ],
      rows: [
        for (final s in summaries)
          [
            SiteCell(s['name']! as String, link: s['slug'] as String?),
            SiteCell('${s['games']}', s: s['games'] as int),
            SiteCell(pct0(s['winRate']! as double),
                s: s['winRate'] as double, tone: 'wr'),
            SiteCell('${s['seasons']}', s: s['seasons'] as int),
          ]
      ],
    ).toJson(),
  };
}

/// One player's profile.
Map<String, Object?> playerJson(ExportContext x, Player p) {
  final acc = x.read(playerAccomplishmentsProvider(p));
  final leagues = x.read(playerLeaguesProvider(p));
  final perSeason = {
    for (final e in x
            .read(seasonGamesProvider)
            .where((e) => e.name == p.displayName)
            .firstOrNull
            ?.seasonData ??
        const <SeasonEntry>[])
      e.seasonId: e.games
  };

  final roleGames = <Role, int>{};
  for (final MapEntry(key: value, value: n) in x.read(playerRoleGamesProvider(p)).entries) {
    if (Role.findByValue(value) case final r?) roleGames[r] = (roleGames[r] ?? 0) + n;
  }
  final roleWins = <Role, int>{};
  for (final MapEntry(key: value, value: n) in x.read(playerRoleWinsProvider(p)).entries) {
    if (Role.findByValue(value) case final r?) roleWins[r] = (roleWins[r] ?? 0) + n;
  }
  final totalRoleGames = roleGames.values.fold(0, (a, b) => a + b);
  final percentiles = x.read(roleWinRatePercentilesProvider(p));
  String? top(double? v) =>
      v == null ? null : 'Топ ${v < 1 ? v.toStringAsFixed(1) : v.toInt()}%';

  final fk = x.read(playerFirstKillProvider(p));
  final bm = x.read(playerBestMovesProvider(p));
  final sf = x.read(playerSupportFiveProvider(p));
  final pr = x.read(playerProtocolProvider(p));

  return {
    ..._summary(x, p),
    'accomplishments': {
      'total': acc.sumOfNominations() + acc.mostKilled,
      'groups': _awardGroups(acc),
      'main': [acc.firsts, acc.seconds, acc.thirds],
      'small': [acc.smallFirsts, acc.smallSeconds, acc.smallThirds],
      'awards': {
        'mvp': acc.mvp,
        'sheriff': acc.bestSheriff,
        'don': acc.bestDon,
        'civilian': acc.bestCivilian,
        'mafia': acc.bestMafia,
        'killed': acc.mostKilled,
      },
      'tournaments': [
        for (final t in TournamentType.values)
          if (acc.tournamentPodiums(t) > 0)
            {
              'type': t.name,
              'label': tournamentLabel(t),
              'podiums': acc.tournamentPodiums(t),
              'places': acc.tournamentPlaces[t] ?? const [0, 0, 0],
            }
      ],
    },
    'timeline': [
      for (final c in x.seasons)
        {
          'seasonId': c.id,
          'title': seasonTitle(c.title),
          'games': perSeason[c.id] ?? 0,
          'league': (leagues[c.id] ?? SeasonLeague.none).name,
          // Games still missing for the main league of a season in progress.
          if (c.thresholdLive &&
              (perSeason[c.id] ?? 0) > 0 &&
              (perSeason[c.id] ?? 0) < c.gameLimit)
            'needed': c.gameLimit - perSeason[c.id]!,
        }
    ],
    'roles': [
      for (final r in _profileRoleOrder)
        if ((roleGames[r] ?? 0) > 0)
          {
            'role': r.name,
            'label': roleLabel(r),
            'games': roleGames[r],
            'wins': roleWins[r] ?? 0,
            'share': roleGames[r]! / totalRoleGames,
            'top': top(percentiles[r]),
          }
    ],
    'firstKill': {
      'total': fk.total,
      'cityLost': fk.cityLost,
      'civSherGames': fk.civSherGames,
    },
    'bestMoves': {
      'firstKilled': bm.isFirstKilled,
      'zero': bm.zeroBlacks,
      'one': bm.oneBlack,
      'two': bm.twoBlacks,
      'three': bm.threeBlacks,
    },
    'supportFive': {
      'games': sf.games,
      'blackCalls': sf.blackCalls,
      'blackHits': sf.blackHits,
      'redCalls': sf.redCalls,
      'redHits': sf.redHits,
      'avgPoints': sf.games == 0
          ? 0
          : double.parse((sf.points / sf.games).toStringAsFixed(2)),
      ..._callLists(x, sf.blackBy, 'topBlack', 'missBlack'),
      ..._callLists(x, sf.redBy, 'topRed', 'missRed'),
    },
    'protocol': {
      'games': pr.protocols,
      'blackCalls': pr.blackCalls,
      'blackHits': pr.blackHits,
      'redCalls': pr.redCalls,
      'redHits': pr.redHits,
      ..._callLists(x, pr.blackBy, 'topBlack', 'missBlack',
          minCalls: kProtocolMinCalls),
      ..._callLists(x, pr.redBy, 'topRed', 'missRed',
          minCalls: kProtocolMinCalls),
    },
  };
}

/// Fewest calls on one player for the ОП percentages: one lucky call is not 100%.
const kSupportFiveMinCalls = 3;

/// The same for protocols, which name fewer players.
const kProtocolMinCalls = 2;

/// For one colour of a player's ОП or protocol calls: the three players called right most
/// often and the three called wrong most often, by share of calls (at least
/// [minCalls]), merged across sheet spellings of the same person.
/// «Right» needs at least half the calls right, «wrong» more than half wrong, so
/// nobody is in both. Ties go to more calls.
Map<String, List<Map<String, Object?>>> _callLists(
  ExportContext x,
  Map<String, CallCount> by,
  String topKey,
  String missKey, {
  int minCalls = kSupportFiveMinCalls,
}) {
  final resolver = x.read(playerResolverProvider);
  final onSite = {for (final p in x.players) p.id};
  final merged = <String, (Player, int, int)>{};
  for (final MapEntry(key: raw, value: c) in by.entries) {
    final p = resolver.resolve(raw);
    final k = personKey(p);
    final m = merged[k];
    merged[k] = (p, (m?.$2 ?? 0) + c.calls, (m?.$3 ?? 0) + c.hits);
  }
  final pool = merged.values
      .where((m) => m.$2 >= minCalls)
      .toList();
  List<(Player, int, int)> ranked(
    double Function((Player, int, int)) rate, {
    bool wrongList = false,
  }) =>
      pool
          .where((m) => rate(m) > 0.5 || (rate(m) == 0.5 && !wrongList))
          .toList()
        ..sort((a, b) {
          final d = rate(b).compareTo(rate(a));
          return d != 0 ? d : b.$2 - a.$2;
        });
  final top = ranked((m) => m.$3 / m.$2).take(3).toList();
  final miss = ranked(
    (m) => (m.$2 - m.$3) / m.$2,
    wrongList: true,
  ).take(3).toList();
  List<Map<String, Object?>> json(List<(Player, int, int)> l) => [
    for (final (p, calls, hits) in l)
      {
        'name': p.displayName,
        if (onSite.contains(p.id)) 'slug': x.slugs[p.id],
        'calls': calls,
        'hits': hits,
      },
  ];
  return {topKey: json(top), missKey: json(miss)};
}

const _medals = ['gold', 'silver', 'bronze'];

/// The profile's award cards, grouped like the app's Accomplishments section:
/// one card per place or award, with where it was earned.
List<Map<String, Object?>> _awardGroups(PlayerAccomplishments acc) {
  Map<String, Object?> card(String key, String label, String icon, String tone,
          {String? kind, String? kindType}) =>
      {
        'label': label,
        'icon': icon,
        'tone': tone,
        'kind': ?kind,
        'kindType': ?kindType,
        'count': acc.where[key]?.length ?? 0,
        'where': acc.where[key] ?? const <String>[],
      };
  List<Map<String, Object?>> podium(String prefix) => [
        for (var i = 0; i < 3; i++)
          card('$prefix:$i', placeLabel(i), 'trophy', _medals[i]),
      ];

  final groups = [
    ('Вища ліга', podium('main')),
    ('Мала ліга', podium('small')),
    ('Нагороди сезону', [
      card('mvp', 'MVP', 'star', 'mvp'),
      card('sheriff', 'Кращий шериф', 'sheriff', 'sheriff'),
      card('civilian', 'Кращий мирний', 'civilian', 'civilian'),
      card('mafia', 'Краща мафія', 'mafia', 'mafia'),
      card('don', 'Кращий дон', 'don', 'don'),
      card('killed', 'Найчастіше вбитий', 'killed', 'killed'),
    ]),
    ('Призові місця на турнірах', [
      for (final t in TournamentType.values)
        for (var i = 0; i < 3; i++)
          card('${t.name}:$i', placeLabel(i), 'medal', _medals[i],
              kind: tournamentLabel(t), kindType: t.name),
    ]),
  ];
  return [
    for (final (title, cards) in groups)
      if (cards.any((c) => (c['count'] as int) > 0))
        {
          'title': title,
          'cards': [for (final c in cards) if ((c['count'] as int) > 0) c],
        }
  ];
}
