import 'dart:async';

import 'package:flutter/material.dart';

import '../core/bot_profile.dart';
import '../core/fx.dart';
import '../core/lite_data.dart';
import '../core/page_link.dart';
import '../core/palette.dart';
import '../core/util.dart';
import '../ui/common.dart';
import '../ui/shell.dart' show Bus, SubPage;
import '../widgets/lite_widgets.dart';
import 'boite.dart';
import 'composer.dart';
import 'my_bot.dart';

/// Éléments de la boîte à traiter, par type.
class ResumeBoite {
  final int avis, messages;

  /// Vrai si la boîte a plus d'éléments que ceux écoutés (50).
  final bool plus;
  const ResumeBoite(this.avis, this.messages, this.plus);
}

ResumeBoite resumeBoite(LiteSnap<InboxItem>? s) {
  if (s == null) return const ResumeBoite(0, 0, false);
  var a = 0, m = 0;
  for (final x in s.items) {
    if (!x.aTraiter) continue;
    if (x.estMessage) {
      m++;
    } else {
      a++;
    }
  }
  return ResumeBoite(a, m, !s.fin);
}

/// Accueil : état du bot, quota du jour, chiffres et fil de la Page, lus dans Firestore.
class HomeScreen extends StatefulWidget {
  final int gen;
  const HomeScreen({super.key, this.gen = 0});
  @override
  State<HomeScreen> createState() => _HomeScreenState();
}

class _HomeScreenState extends State<HomeScreen> {
  StreamSubscription<LinkedPage?>? _sPage;
  final List<StreamSubscription<dynamic>> _subs = [];
  LinkedPage? _page;
  bool _chargee = false;
  String? _erreur, _idSuivi;
  LiteSnap<PostItem>? _posts;
  LiteSnap<InboxItem>? _inbox;
  QuotaJour? _quota;
  bool? _auto;

  @override
  void initState() {
    super.initState();
    try {
      _sPage = PageLink.watch().listen(
        _surPage,
        onError: (Object e) {
          if (!mounted) return;
          setState(() {
            _chargee = true;
            _erreur = LiteData.messageErreur(e);
          });
        },
      );
    } catch (e) {
      _chargee = true;
      _erreur = LiteData.messageErreur(e);
    }
  }

  @override
  void dispose() {
    _sPage?.cancel();
    _couper();
    super.dispose();
  }

  void _couper() {
    for (final s in _subs) {
      s.cancel();
    }
    _subs.clear();
  }

  void _surPage(LinkedPage? p) {
    if (!mounted) return;
    final id = p?.id;
    String? erreur;
    if (id != _idSuivi) {
      _couper();
      _idSuivi = id;
      _posts = null;
      _inbox = null;
      _quota = null;
      _auto = null;
      Bus.setAvis(0);
      Bus.setMsg(0);
      if (id != null) erreur = _suivre(id);
    }
    setState(() {
      _page = p;
      _chargee = true;
      _erreur = erreur;
    });
  }

  void _ecoute<T>(Stream<T> s, void Function(T v) f) {
    _subs.add(s.listen(
      (v) {
        if (mounted) setState(() => f(v));
      },
      onError: (Object e) {
        if (mounted) setState(() => _erreur = LiteData.messageErreur(e));
      },
    ));
  }

  /// Ouvre les écoutes de la Page ; renvoie un message si elles ne peuvent pas démarrer.
  String? _suivre(String id) {
    try {
      _ecoute<LiteSnap<PostItem>>(LiteData.watchPosts(id), (v) => _posts = v);
      _subs.add(LiteData.watchInbox(id).listen(
        (v) {
          if (!mounted) return;
          setState(() => _inbox = v);
          final r = resumeBoite(v);
          Bus.setAvis(r.avis);
          Bus.setMsg(r.messages);
        },
        onError: (Object e) {
          if (mounted) setState(() => _erreur = LiteData.messageErreur(e));
        },
      ));
      _ecoute<QuotaJour?>(LiteData.watchQuota(id), (v) => _quota = v);
      _ecoute<BotProfil>(BotData.watchProfil(id), (v) => _auto = v.reponsesAuto);
      return null;
    } catch (e) {
      return LiteData.messageErreur(e);
    }
  }

  void _go(String title, Widget screen) {
    Fx.tick();
    Navigator.of(context).push(
      MaterialPageRoute<void>(builder: (_) => SubPage(title, child: screen)),
    );
  }

  @override
  Widget build(BuildContext context) {
    return HomeView(
      page: _page,
      pageChargee: _chargee,
      posts: _posts,
      inbox: _inbox,
      quota: _quota,
      reponsesAuto: _auto,
      erreur: _erreur,
      onBoite: () => _go('Boîte unifiée', const BoiteScreen()),
      onPublier: () => _go('Composer', const ComposerScreen()),
      onBot: () => _go('Mon bot', const MyBotPage()),
    );
  }
}

/// Affichage de l'Accueil à partir de données déjà lues (sans accès à Firebase).
class HomeView extends StatelessWidget {
  final LinkedPage? page;
  final bool pageChargee;
  final LiteSnap<PostItem>? posts;
  final LiteSnap<InboxItem>? inbox;
  final QuotaJour? quota;
  final bool? reponsesAuto;
  final String? erreur;
  final DateTime? maintenant;
  final VoidCallback? onBoite, onPublier, onBot;
  const HomeView({
    super.key,
    required this.page,
    required this.pageChargee,
    this.posts,
    this.inbox,
    this.quota,
    this.reponsesAuto,
    this.erreur,
    this.maintenant,
    this.onBoite,
    this.onPublier,
    this.onBot,
  });

  @override
  Widget build(BuildContext context) {
    final c = context.p;
    if (!pageChargee) {
      return ListView(
        padding: const EdgeInsets.all(12),
        children: const [
          KSkeleton(64),
          SizedBox(height: 12),
          KSkeleton(90),
          SizedBox(height: 12),
          KSkeleton(110),
        ],
      );
    }
    final p = page;
    if (p == null) {
      return ListView(
        padding: const EdgeInsets.fromLTRB(14, 6, 14, 96),
        children: [
          if (erreur != null) _carteErreur(c, erreur!),
          const KEmpty(
            Icons.link_off_rounded,
            'Aucune Page liée.',
            sub: 'Liez votre Page dans Réglages pour voir son activité.',
          ),
        ],
      );
    }
    final now = maintenant ?? DateTime.now();
    final boite = resumeBoite(inbox);
    final ps = posts;
    final horsLigne = (ps?.horsLigne ?? false) || (inbox?.horsLigne ?? false);
    final r7 = resumePeriode(ps?.items ?? const <PostItem>[], 7, now);
    return ListView(
      physics: const AlwaysScrollableScrollPhysics(),
      padding: const EdgeInsets.fromLTRB(0, 6, 0, 96),
      children: [
        LiteHorsLigne(horsLigne),
        _hero(c, p, boite, horsLigne),
        const SizedBox(height: 14),
        Padding(
          padding: const EdgeInsets.symmetric(horizontal: 14),
          child: BotEtatCard(
            etat: p.etat,
            message: p.message,
            reponsesAuto: reponsesAuto,
            quota: quota,
            onTap: onBot,
          ),
        ),
        const SizedBox(height: 14),
        _kpis(c, r7, ps != null),
        const SizedBox(height: 14),
        _quickActions(c),
        const SizedBox(height: 14),
        _compose(c, p),
        if (erreur != null) ...[
          const SizedBox(height: 10),
          Padding(
            padding: const EdgeInsets.symmetric(horizontal: 14),
            child: _carteErreur(c, erreur!),
          ),
        ],
        const SizedBox(height: 10),
        ..._fil(c, p, ps),
      ],
    );
  }

  Widget _carteErreur(Palette c, String message) => KCard(
        child: Row(
          children: [
            Icon(Icons.error_outline_rounded, size: 18, color: c.ink),
            const SizedBox(width: 10),
            Expanded(child: Text(message, style: T.body(c))),
          ],
        ),
      );

  /* ---------- en-tête ---------- */

  Widget _hero(Palette c, LinkedPage p, ResumeBoite b, bool horsLigne) {
    final sous = erreur != null
        ? 'Certaines données sont indisponibles'
        : horsLigne
            ? 'Données enregistrées sur ce téléphone'
            : 'Vue d’ensemble de votre activité';
    final avis = b.plus ? '${b.avis}+' : '${b.avis}';
    final msg = b.plus ? '${b.messages}+' : '${b.messages}';
    return Container(
      margin: const EdgeInsets.fromLTRB(14, 8, 14, 0),
      padding: const EdgeInsets.all(18),
      decoration: BoxDecoration(
        color: c.heroBg,
        borderRadius: BorderRadius.circular(22),
        boxShadow: [
          BoxShadow(
            color: Colors.black.withValues(alpha: .08),
            blurRadius: 18,
            offset: const Offset(0, 7),
          ),
        ],
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Row(
            children: [
              Container(
                width: 42,
                height: 42,
                decoration: BoxDecoration(
                  color: c.heroInk.withValues(alpha: .10),
                  borderRadius: BorderRadius.circular(14),
                ),
                child: Icon(Icons.dashboard_rounded, color: c.heroInk, size: 21),
              ),
              const SizedBox(width: 11),
              Expanded(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Text(
                      'TABLEAU DE BORD',
                      style: TextStyle(
                        color: c.heroMut,
                        fontSize: 9,
                        fontWeight: FontWeight.w800,
                        letterSpacing: 1.5,
                      ),
                    ),
                    const SizedBox(height: 3),
                    Text(
                      p.nom,
                      maxLines: 1,
                      overflow: TextOverflow.ellipsis,
                      style: TextStyle(
                        color: c.heroInk,
                        fontSize: 17,
                        fontWeight: FontWeight.w800,
                      ),
                    ),
                  ],
                ),
              ),
            ],
          ),
          const SizedBox(height: 18),
          Text('Pilotez votre Page.',
              style: T.hero(c).copyWith(fontSize: 21, height: 1.18)),
          const SizedBox(height: 6),
          Text(sous, style: TextStyle(color: c.heroMut, fontSize: 11.5)),
          const SizedBox(height: 16),
          Row(
            children: [
              _heroCounter(c, Icons.mode_comment_outlined, avis, 'avis à traiter'),
              const SizedBox(width: 18),
              Container(
                  width: 1, height: 28, color: c.heroInk.withValues(alpha: .14)),
              const SizedBox(width: 18),
              _heroCounter(
                  c, Icons.chat_bubble_outline_rounded, msg, 'messages à traiter'),
            ],
          ),
        ],
      ),
    );
  }

  Widget _heroCounter(Palette c, IconData icon, String value, String label) {
    return Expanded(
      child: Row(
        children: [
          Icon(icon, color: c.heroMut, size: 17),
          const SizedBox(width: 8),
          Flexible(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text(
                  value,
                  style: TextStyle(
                    color: c.heroInk,
                    fontSize: 17,
                    fontWeight: FontWeight.w800,
                  ),
                ),
                Text(
                  label,
                  maxLines: 1,
                  overflow: TextOverflow.ellipsis,
                  style: TextStyle(color: c.heroMut, fontSize: 9.5),
                ),
              ],
            ),
          ),
        ],
      ),
    );
  }

  /* ---------- chiffres des 7 derniers jours ---------- */

  Widget _kpis(Palette c, ResumePeriode r, bool charge) {
    String v(int n) => charge ? nf(n) : '—';
    return Container(
      margin: const EdgeInsets.symmetric(horizontal: 14),
      padding: const EdgeInsets.symmetric(horizontal: 4, vertical: 10),
      decoration: BoxDecoration(
        color: c.card,
        borderRadius: BorderRadius.circular(14),
        border: Border.all(color: c.line),
      ),
      child: Row(
        children: [
          Expanded(child: _kpi(c, v(r.publications), 'Publications · 7 j')),
          _vdiv(c),
          Expanded(child: _kpi(c, v(r.reactions), 'Réactions')),
          _vdiv(c),
          Expanded(child: _kpi(c, v(r.commentaires), 'Commentaires')),
        ],
      ),
    );
  }

  Widget _kpi(Palette c, String valeur, String label) {
    return Column(
      children: [
        FittedBox(fit: BoxFit.scaleDown, child: Text(valeur, style: T.kpi(c))),
        const SizedBox(height: 2),
        FittedBox(
          fit: BoxFit.scaleDown,
          child: Text(
            label.toUpperCase(),
            style: T.micro(c).copyWith(fontSize: 9, letterSpacing: 1.26),
          ),
        ),
      ],
    );
  }

  Widget _vdiv(Palette c) => Container(
        width: 1,
        height: 30,
        margin: const EdgeInsets.symmetric(horizontal: 8),
        color: c.line,
      );

  /* ---------- raccourcis ---------- */

  Widget _quickActions(Palette c) {
    return SizedBox(
      height: 84,
      child: ListView(
        scrollDirection: Axis.horizontal,
        padding: const EdgeInsets.symmetric(horizontal: 14),
        children: [
          _quickAction(c, Icons.inbox_rounded, 'Boîte', 'Messages & avis', onBoite),
          _quickAction(c, Icons.edit_note_rounded, 'Publier', 'Nouveau contenu',
              onPublier),
          _quickAction(c, Icons.smart_toy_outlined, 'Mon bot', 'Profil & réglages',
              onBot),
        ],
      ),
    );
  }

  Widget _quickAction(Palette c, IconData icon, String title, String sub,
      VoidCallback? onTap) {
    return Padding(
      padding: const EdgeInsets.only(right: 9),
      child: Press(
        onTap: onTap,
        child: Container(
          width: 142,
          padding: const EdgeInsets.all(11),
          decoration: BoxDecoration(
            color: c.card,
            borderRadius: BorderRadius.circular(15),
            border: Border.all(color: c.line),
          ),
          child: Row(
            children: [
              Container(
                width: 34,
                height: 34,
                decoration: BoxDecoration(
                  color: c.soft,
                  borderRadius: BorderRadius.circular(11),
                ),
                child: Icon(icon, color: c.accent, size: 18),
              ),
              const SizedBox(width: 8),
              Expanded(
                child: Column(
                  mainAxisAlignment: MainAxisAlignment.center,
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Text(title,
                        maxLines: 1,
                        overflow: TextOverflow.ellipsis,
                        style: T.strong(c).copyWith(fontSize: 11.5)),
                    const SizedBox(height: 2),
                    Text(sub,
                        maxLines: 1,
                        overflow: TextOverflow.ellipsis,
                        style: T.caption(c).copyWith(fontSize: 9)),
                  ],
                ),
              ),
            ],
          ),
        ),
      ),
    );
  }

  /* ---------- barre de rédaction ---------- */

  Widget _compose(Palette c, LinkedPage p) {
    final nom = p.nom.trim();
    final initiale =
        nom.isEmpty ? 'P' : String.fromCharCodes(nom.runes.take(1)).toUpperCase();
    return Padding(
      padding: const EdgeInsets.symmetric(horizontal: 14),
      child: Row(
        children: [
          Container(
            width: 36,
            height: 36,
            alignment: Alignment.center,
            decoration: BoxDecoration(color: c.accent, shape: BoxShape.circle),
            child: Text(
              initiale,
              style: TextStyle(
                color: c.onAccent,
                fontSize: 15,
                fontWeight: FontWeight.w800,
              ),
            ),
          ),
          const SizedBox(width: 10),
          Expanded(
            child: Press(
              onTap: onPublier,
              child: Container(
                height: 40,
                padding: const EdgeInsets.symmetric(horizontal: 14),
                alignment: Alignment.centerLeft,
                decoration: BoxDecoration(
                  color: c.card,
                  borderRadius: BorderRadius.circular(21),
                  border: Border.all(color: c.line),
                ),
                child: Text(
                  'Quoi de neuf ?',
                  maxLines: 1,
                  overflow: TextOverflow.ellipsis,
                  style: TextStyle(fontSize: 13, color: c.muted),
                ),
              ),
            ),
          ),
        ],
      ),
    );
  }

  /* ---------- fil de la Page ---------- */

  List<Widget> _fil(Palette c, LinkedPage p, LiteSnap<PostItem>? ps) {
    if (ps == null) {
      return const [
        Padding(
          padding: EdgeInsets.symmetric(horizontal: 14),
          child: KSkeleton(110),
        ),
      ];
    }
    if (ps.items.isEmpty) {
      return const [
        Padding(
          padding: EdgeInsets.symmetric(horizontal: 14),
          child: KEmpty(
            Icons.feed_outlined,
            'Rien encore sur la Page.',
            sub: 'Les publications arrivent après le prochain cycle du bot '
                '(toutes les 6 heures).',
          ),
        ),
      ];
    }
    return [
      Padding(
        padding: const EdgeInsets.symmetric(horizontal: 10),
        child: Column(
          children: [
            for (final x in ps.items)
              Padding(
                padding: const EdgeInsets.only(bottom: 10),
                child: LitePostCard(post: x, pageName: p.nom),
              ),
          ],
        ),
      ),
    ];
  }
}
