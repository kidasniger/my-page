import 'dart:async';

import 'package:cloud_firestore/cloud_firestore.dart';
import 'package:flutter/material.dart';

import '../core/api.dart' show Api;
import '../core/data.dart' show Journal;
import '../core/fx.dart';
import '../core/lite_data.dart';
import '../core/page_link.dart';
import '../core/palette.dart';
import '../core/util.dart';
import '../ui/common.dart';
import '../ui/forms.dart';
import '../ui/shell.dart' show Bus, SubPage;
import '../widgets/lite_widgets.dart';
import '../widgets/post_card.dart' show avatarInitiales;
import 'conversation_detail.dart';
import 'settings.dart';

/// Filtres de la boîte : 0 Tout, 1 À traiter, 2 Avis, 3 Messages.
/// Retourne les éléments filtrés et cherchés, du plus récent au plus ancien.
List<InboxItem> filtrerBoite(List<InboxItem> items, int filtre, String q) {
  final r = q.trim().toLowerCase();
  final out = items.where((x) {
    if (r.isNotEmpty &&
        !x.nomAffiche.toLowerCase().contains(r) &&
        !x.texte.toLowerCase().contains(r) &&
        !x.post.toLowerCase().contains(r)) {
      return false;
    }
    return switch (filtre) {
      1 => x.aTraiter,
      2 => !x.estMessage,
      3 => x.estMessage,
      _ => true,
    };
  }).toList();
  out.sort((a, b) {
    final ta = a.ts, tb = b.ts;
    if (ta == null && tb == null) return 0;
    if (ta == null) return 1;
    if (tb == null) return -1;
    return tb.compareTo(ta);
  });
  return out;
}

/// Copie d'un élément avec un autre état « traité ».
InboxItem avecTraite(InboxItem x, bool traite) => InboxItem(
      id: x.id,
      pageId: x.pageId,
      type: x.type,
      texte: x.texte,
      nom: x.nom,
      post: x.post,
      ts: x.ts,
      repondu: x.repondu,
      traite: traite,
    );

/// Boîte : avis et messages de la Page, lus en direct dans Firestore (50 derniers + pagination).
class BoiteScreen extends StatefulWidget {
  final int filtreInitial; // 1 = avis, 2 = messages (depuis l'accueil)
  final String rechercheInitiale;
  const BoiteScreen(
      {super.key, this.filtreInitial = 0, this.rechercheInitiale = ''});
  @override
  State<BoiteScreen> createState() => _BoiteScreenState();
}

class _BoiteScreenState extends State<BoiteScreen> {
  StreamSubscription<LinkedPage?>? _sPage;
  StreamSubscription<LiteSnap<InboxItem>>? _sInbox;
  String? _pageId, _erreur;
  bool _chargee = false, _fin = true, _plusEnCours = false;
  LiteSnap<InboxItem>? _live;
  final List<InboxItem> _extra = [];
  DocumentSnapshot<Map<String, dynamic>>? _curseur;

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
    _sInbox?.cancel();
    super.dispose();
  }

  void _surPage(LinkedPage? p) {
    if (!mounted) return;
    final id = p?.id;
    String? erreur;
    if (id != _pageId) {
      _sInbox?.cancel();
      _sInbox = null;
      _pageId = id;
      _live = null;
      _extra.clear();
      _curseur = null;
      _fin = true;
      Bus.setAvis(0);
      Bus.setMsg(0);
      if (id != null) {
        try {
          _sInbox = LiteData.watchInbox(id).listen(
            _surInbox,
            onError: (Object e) {
              if (mounted) setState(() => _erreur = LiteData.messageErreur(e));
            },
          );
        } catch (e) {
          erreur = LiteData.messageErreur(e);
        }
      }
    }
    setState(() {
      _chargee = true;
      _erreur = erreur;
    });
  }

  void _surInbox(LiteSnap<InboxItem> v) {
    if (!mounted) return;
    setState(() {
      _live = v;
      _erreur = null;
      if (_extra.isEmpty) {
        _curseur = v.dernier;
        _fin = v.fin;
      }
    });
    var a = 0, m = 0;
    for (final x in v.items) {
      if (!x.aTraiter) continue;
      if (x.estMessage) {
        m++;
      } else {
        a++;
      }
    }
    Bus.setAvis(a);
    Bus.setMsg(m);
  }

  List<InboxItem> get _items {
    final live = _live?.items ?? const <InboxItem>[];
    final ids = {for (final x in live) x.id};
    return [...live, for (final x in _extra) if (!ids.contains(x.id)) x];
  }

  Future<void> _plus() async {
    final id = _pageId, cur = _curseur;
    if (id == null || cur == null || _fin || _plusEnCours) return;
    setState(() => _plusEnCours = true);
    try {
      final s = await LiteData.plusInbox(id, cur);
      if (!mounted) return;
      setState(() {
        _extra.addAll(s.items);
        _curseur = s.dernier ?? _curseur;
        _fin = s.fin;
        _plusEnCours = false;
      });
    } catch (e) {
      if (!mounted) return;
      setState(() {
        _plusEnCours = false;
        _erreur = LiteData.messageErreur(e);
      });
    }
  }

  Future<void> _toggle(InboxItem x) async {
    try {
      await LiteData.marquerTraite(x.id, !x.traite);
      if (!mounted) return;
      final i = _extra.indexWhere((e) => e.id == x.id);
      if (i >= 0) setState(() => _extra[i] = avecTraite(x, !x.traite));
    } catch (e) {
      if (mounted) kToast(context, LiteData.messageErreur(e), bad: true);
    }
  }

  void _ouvrir(InboxItem x) {
    Fx.tick();
    Navigator.of(context).push(MaterialPageRoute<void>(
      builder: (_) =>
          ConversationDetailScreen(conversationId: x.id, item: x),
    ));
  }

  void _reglages() {
    Fx.tick();
    Navigator.of(context).push(MaterialPageRoute<void>(
        builder: (_) => const SubPage('Réglages', child: SettingsScreen())));
  }

  @override
  Widget build(BuildContext context) {
    return BoiteView(
      items: _items,
      chargee: _chargee,
      aucunePage: _chargee && _pageId == null,
      horsLigne: _live?.horsLigne ?? false,
      fin: _fin,
      plusEnCours: _plusEnCours,
      erreur: _erreur,
      filtreInitial: widget.filtreInitial,
      rechercheInitiale: widget.rechercheInitiale,
      onOpen: _ouvrir,
      onToggle: _toggle,
      onPlus: _plus,
      onReglages: _reglages,
    );
  }
}

/// Affichage de la boîte à partir de données déjà lues (sans accès à Firebase).
class BoiteView extends StatefulWidget {
  final List<InboxItem> items;
  final bool chargee, aucunePage, horsLigne, fin, plusEnCours;
  final String? erreur;
  final int filtreInitial;
  final String rechercheInitiale;
  final ValueChanged<InboxItem>? onOpen, onToggle;
  final VoidCallback? onPlus, onReglages;
  const BoiteView({
    super.key,
    required this.items,
    required this.chargee,
    this.aucunePage = false,
    this.horsLigne = false,
    this.fin = true,
    this.plusEnCours = false,
    this.erreur,
    this.filtreInitial = 0,
    this.rechercheInitiale = '',
    this.onOpen,
    this.onToggle,
    this.onPlus,
    this.onReglages,
  });
  @override
  State<BoiteView> createState() => _BoiteViewState();
}

class _BoiteViewState extends State<BoiteView> {
  int _filtre = 0;
  bool _cherche = false;
  String _q = '';

  @override
  void initState() {
    super.initState();
    _q = widget.rechercheInitiale;
    _cherche = _q.isNotEmpty;
    _filtre = switch (widget.filtreInitial) {
      1 => 2,
      2 => 3,
      _ => 0,
    };
  }

  @override
  Widget build(BuildContext context) {
    final c = context.p;
    if (!widget.chargee) {
      return ListView(padding: const EdgeInsets.all(12), children: const [
        KSkeleton(70),
        SizedBox(height: 10),
        KSkeleton(70),
        SizedBox(height: 10),
        KSkeleton(70),
      ]);
    }
    if (widget.aucunePage) {
      return ListView(
        padding: const EdgeInsets.fromLTRB(14, 6, 14, 96),
        children: [
          _tete(c),
          if (widget.erreur != null) ...[
            const SizedBox(height: 8),
            _carteErreur(c, widget.erreur!),
          ],
          const SizedBox(height: 24),
          const KEmpty(
            Icons.link_off_rounded,
            'Aucune Page liée.',
            sub: 'Liez votre Page dans Réglages pour voir sa boîte.',
          ),
        ],
      );
    }
    final tous = filtrerBoite(widget.items, _filtre, _q);
    final aTraiter = tous.where((x) => x.aTraiter).toList();
    final reste = tous.where((x) => !x.aTraiter).toList();
    return ListView(
      physics: const AlwaysScrollableScrollPhysics(),
      padding: const EdgeInsets.fromLTRB(0, 6, 0, 96),
      children: [
        LiteHorsLigne(widget.horsLigne),
        _tete(c),
        _chips(c),
        if (_cherche) ...[
          const SizedBox(height: 4),
          _champRecherche(c),
        ],
        if (widget.erreur != null)
          Padding(
            padding: const EdgeInsets.fromLTRB(14, 8, 14, 0),
            child: _carteErreur(c, widget.erreur!),
          ),
        const SizedBox(height: 8),
        if (tous.isEmpty)
          Padding(
            padding: const EdgeInsets.only(top: 24),
            child: KEmpty(
              Icons.inbox_outlined,
              _q.isEmpty ? 'Boîte vide pour ce filtre.' : 'Aucun résultat.',
              sub: _q.isEmpty
                  ? 'Le bot la remplit à chaque cycle de lecture.'
                  : 'Essaie un autre mot.',
            ),
          )
        else if (_filtre == 0) ...[
          _section(c, 'À TRAITER', aTraiter),
          if (aTraiter.isNotEmpty && reste.isNotEmpty)
            const SizedBox(height: 14),
          _section(c, 'PLUS TÔT', reste),
        ] else
          _section(c, null, tous),
        if (!widget.fin) _pied(c),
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

  Widget _pied(Palette c) {
    return Padding(
      padding: const EdgeInsets.only(top: 14),
      child: Center(
        child: widget.plusEnCours
            ? SizedBox(
                width: 20,
                height: 20,
                child: CircularProgressIndicator(
                    strokeWidth: 2, color: c.muted),
              )
            : Press(
                onTap: widget.onPlus,
                child: Container(
                  padding:
                      const EdgeInsets.symmetric(horizontal: 18, vertical: 9),
                  decoration: BoxDecoration(
                    borderRadius: BorderRadius.circular(99),
                    border: Border.all(color: c.line),
                  ),
                  child: Text('Charger plus',
                      style: T.strong(c).copyWith(fontSize: 12.5)),
                ),
              ),
      ),
    );
  }

  Widget _section(Palette c, String? titre, List<InboxItem> liste) {
    if (liste.isEmpty) return const SizedBox();
    return Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
      if (titre != null)
        Padding(
          padding: const EdgeInsets.fromLTRB(14, 2, 14, 6),
          child: Text(titre, style: T.micro(c)),
        ),
      Container(
        margin: const EdgeInsets.symmetric(horizontal: 10),
        decoration: BoxDecoration(
            color: c.card,
            borderRadius: BorderRadius.circular(14),
            border: Border.all(color: c.line)),
        child: Column(children: [
          for (var i = 0; i < liste.length; i++) ...[
            if (i > 0) Divider(height: 1, thickness: 1, color: c.line),
            _ligne(c, liste[i]),
          ],
        ]),
      ),
    ]);
  }

  /* ---------- en-tête : titre, recherche, réglages ---------- */

  Widget _tete(Palette c) {
    return Padding(
      padding: const EdgeInsets.symmetric(horizontal: 14),
      child: Row(children: [
        Text('Boîte',
            style: TextStyle(
                fontFamily: T.kpi(c).fontFamily,
                fontSize: 26,
                fontWeight: FontWeight.w800,
                letterSpacing: -.5,
                color: c.ink)),
        const Spacer(),
        _ic(c, Icons.search_outlined, () {
          Fx.tick();
          setState(() => _cherche = !_cherche);
        }),
        const SizedBox(width: 8),
        _ic(c, Icons.settings_outlined, widget.onReglages),
      ]),
    );
  }

  Widget _ic(Palette c, IconData ic, VoidCallback? f) {
    return Press(
      onTap: f,
      child: Container(
        width: 36,
        height: 36,
        decoration: BoxDecoration(
            color: c.chip, borderRadius: BorderRadius.circular(18)),
        child: Icon(ic, size: 17, color: c.ink),
      ),
    );
  }

  Widget _champRecherche(Palette c) {
    return Padding(
      padding: const EdgeInsets.symmetric(horizontal: 14),
      child: Row(children: [
        Expanded(
          child: KEdit(
            text: _q,
            hint: 'Chercher un nom ou un texte...',
            onChanged: (v) => setState(() => _q = v),
          ),
        ),
        const SizedBox(width: 8),
        Press(
          onTap: () => setState(() {
            _q = '';
            _cherche = false;
          }),
          child: Container(
            width: 40,
            height: 40,
            decoration: BoxDecoration(
                color: c.soft,
                borderRadius: BorderRadius.circular(12),
                border: Border.all(color: c.line)),
            child: Icon(Icons.close, size: 17, color: c.ink),
          ),
        ),
      ]),
    );
  }

  /* ---------- filtres ---------- */

  Widget _chips(Palette c) {
    final its = widget.items;
    final nbATraiter = its.where((x) => x.aTraiter).length;
    final nbAvis = its.where((x) => !x.estMessage).length;
    final nbMsgs = its.where((x) => x.estMessage).length;
    final labels = [
      ('Tout', ''),
      ('À traiter', nbATraiter > 0 ? '$nbATraiter' : ''),
      ('Avis', nbAvis > 0 ? '$nbAvis' : ''),
      ('Messages', nbMsgs > 0 ? '$nbMsgs' : ''),
    ];
    return SizedBox(
      height: 34,
      child: ListView(
        scrollDirection: Axis.horizontal,
        padding: const EdgeInsets.symmetric(horizontal: 14),
        shrinkWrap: true,
        children: [
          for (var i = 0; i < labels.length; i++)
            Padding(
              padding: EdgeInsets.only(right: i == labels.length - 1 ? 0 : 8),
              child: Press(
                onTap: () {
                  Fx.tick();
                  setState(() => _filtre = i);
                },
                child: Container(
                  padding:
                      const EdgeInsets.symmetric(horizontal: 14, vertical: 7),
                  decoration: BoxDecoration(
                      color: _filtre == i ? c.accent : c.card,
                      borderRadius: BorderRadius.circular(99),
                      border: Border.all(
                          color: _filtre == i ? c.accent : c.line)),
                  child: Row(mainAxisSize: MainAxisSize.min, children: [
                    Text(labels[i].$1,
                        style: TextStyle(
                            fontSize: 12.5,
                            fontWeight: FontWeight.w700,
                            color: _filtre == i ? c.onAccent : c.muted)),
                    if (labels[i].$2.isNotEmpty) ...[
                      const SizedBox(width: 5),
                      Text(labels[i].$2,
                          style: TextStyle(
                              fontSize: 12.5,
                              fontWeight: FontWeight.w700,
                              color: _filtre == i ? c.onAccent : c.muted)),
                    ],
                  ]),
                ),
              ),
            ),
        ],
      ),
    );
  }

  /* ---------- une ligne ---------- */

  Widget _ligne(Palette c, InboxItem x) {
    final ts = x.ts;
    return Press(
      onTap: widget.onOpen == null ? null : () => widget.onOpen!(x),
      child: Padding(
        padding: const EdgeInsets.symmetric(horizontal: 13, vertical: 12),
        child: Row(children: [
          avatarInitiales(c, x.nomAffiche, 28),
          const SizedBox(width: 10),
          Expanded(
            child:
                Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
              Row(children: [
                Flexible(
                  child: Text(x.nomAffiche,
                      maxLines: 1,
                      overflow: TextOverflow.ellipsis,
                      style: T.strong(c).copyWith(fontSize: 13)),
                ),
                const SizedBox(width: 6),
                _typeChip(c, x.estMessage),
              ]),
              const SizedBox(height: 2),
              Text(
                x.texte.isEmpty ? '(sans texte)' : x.texte,
                maxLines: 2,
                overflow: TextOverflow.ellipsis,
                style: T.caption(c).copyWith(fontSize: 12.5, height: 1.45),
              ),
            ]),
          ),
          const SizedBox(width: 8),
          Column(crossAxisAlignment: CrossAxisAlignment.end, children: [
            if (ts != null)
              Text(relMs(ts.millisecondsSinceEpoch),
                  style: T.caption(c).copyWith(fontSize: 10.5)),
            const SizedBox(height: 3),
            if (x.repondu)
              const StatusChip('Répondu', kind: 1)
            else
              Press(
                onTap: widget.onToggle == null
                    ? null
                    : () => widget.onToggle!(x),
                child: Padding(
                  padding: const EdgeInsets.all(4),
                  child: Icon(
                    x.traite
                        ? Icons.check_circle_rounded
                        : Icons.radio_button_unchecked_rounded,
                    size: 20,
                    color: x.traite ? c.accent : c.muted,
                  ),
                ),
              ),
          ]),
        ]),
      ),
    );
  }

  Widget _typeChip(Palette c, bool message) {
    return Container(
      padding: const EdgeInsets.symmetric(horizontal: 7, vertical: 1.5),
      decoration: BoxDecoration(
          borderRadius: BorderRadius.circular(99),
          border: Border.all(color: c.line)),
      child: Row(mainAxisSize: MainAxisSize.min, children: [
        Icon(message ? Icons.bolt_outlined : Icons.chat_bubble_outline,
            size: 10, color: c.muted),
        const SizedBox(width: 3),
        Text(message ? 'MESSAGE' : 'AVIS',
            style: T.caption(c).copyWith(
                fontSize: 9.5, fontWeight: FontWeight.w700, letterSpacing: .57)),
      ]),
    );
  }
}

/* ---------- zone de réponse à un avis (encore utilisée par la Modération) ---------- */

/// Réponse à un commentaire : mise en file + lancement + journal.
class ReplyBoxAvis extends StatefulWidget {
  final String cid;
  final String nom;
  final VoidCallback onSent;
  const ReplyBoxAvis(
      {super.key, required this.cid, required this.nom, required this.onSent});
  @override
  State<ReplyBoxAvis> createState() => _ReplyBoxAvisState();
}

class _ReplyBoxAvisState extends State<ReplyBoxAvis> {
  final _ta = TextEditingController();
  bool _sent = false;

  @override
  void dispose() {
    _ta.dispose();
    super.dispose();
  }

  Future<void> _envoyer() async {
    final t = _ta.text.trim();
    if (t.isEmpty) throw Exception('Écris une réponse.');
    await Api.updateJson('posts/replies.json', true, (cur) {
      final a = (cur is List ? cur : <dynamic>[]).toList();
      a.add({'comment_id': widget.cid, 'message': t, 'status': 'pending'});
      return a;
    }, 'Réponse (appli de contrôle)');
    await Journal.ajoute('reponse', 'Réponse à ${widget.nom}',
        detail: t.length > 120 ? '${t.substring(0, 120)}…' : t);
    setState(() => _sent = true);
    if (mounted) {
      kToast(context,
          'Réponse mise en file : le bot central la prendra au prochain cycle.');
    }
    widget.onSent();
  }

  @override
  Widget build(BuildContext context) {
    if (_sent) {
      return Text('En file : le bot répondra à son prochain cycle.',
          style: T.caption(context.p));
    }
    return Column(children: [
      KEdit(controller: _ta, hint: 'Ta réponse...', minLines: 2),
      const SizedBox(height: 8),
      ActionBtn('Mettre en file', height: 38, job: _envoyer),
    ]);
  }
}