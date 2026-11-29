import 'dart:async';

import 'package:flutter/material.dart';

import '../core/lite_data.dart';
import '../core/palette.dart';
import '../core/util.dart';
import '../ui/common.dart';
import '../ui/shell.dart' show SubPage;

/// Détail d'un avis ou d'un message de la boîte, suivi en direct dans Firestore.
/// [item] (déjà connu de la liste) s'affiche tout de suite, avant la première lecture.
class ConversationDetailScreen extends StatefulWidget {
  final String conversationId;
  final InboxItem? item;
  const ConversationDetailScreen(
      {super.key, required this.conversationId, this.item});
  @override
  State<ConversationDetailScreen> createState() =>
      _ConversationDetailScreenState();
}

class _ConversationDetailScreenState extends State<ConversationDetailScreen> {
  StreamSubscription<InboxItem?>? _sub;
  InboxItem? _item;
  bool _chargee = false;
  String? _erreur;

  @override
  void initState() {
    super.initState();
    _item = widget.item;
    _chargee = widget.item != null;
    try {
      _sub = LiteData.watchInboxItem(widget.conversationId).listen(
        (v) {
          if (!mounted) return;
          setState(() {
            _item = v;
            _chargee = true;
            _erreur = null;
          });
        },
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
    _sub?.cancel();
    super.dispose();
  }

  Future<void> _basculer() async {
    final x = _item;
    if (x == null) return;
    try {
      await LiteData.marquerTraite(x.id, !x.traite);
    } catch (e) {
      if (mounted) kToast(context, LiteData.messageErreur(e), bad: true);
    }
  }

  @override
  Widget build(BuildContext context) {
    final x = _item;
    return SubPage(
      x != null && !x.estMessage ? 'Avis' : 'Conversation',
      child: ConversationView(
        item: x,
        chargee: _chargee,
        erreur: _erreur,
        onToggle: _basculer,
      ),
    );
  }
}

/// Affichage du détail à partir de données déjà lues (sans accès à Firebase).
class ConversationView extends StatelessWidget {
  final InboxItem? item;
  final bool chargee;
  final String? erreur;
  final VoidCallback? onToggle;
  const ConversationView({
    super.key,
    required this.item,
    required this.chargee,
    this.erreur,
    this.onToggle,
  });

  @override
  Widget build(BuildContext context) {
    final c = context.p;
    final x = item;
    return ListView(
      padding: const EdgeInsets.fromLTRB(14, 10, 14, 30),
      children: [
        if (!chargee && x == null) const KSkeleton(100),
        if (erreur != null) KCard(child: Text(erreur!, style: T.body(c))),
        if (chargee && x == null && erreur == null)
          KCard(
            child: Text(
              'Cette conversation n’est plus présente dans la boîte.',
              style: T.body(c),
            ),
          ),
        if (x != null) ..._detail(context, c, x),
      ],
    );
  }

  List<Widget> _detail(BuildContext context, Palette c, InboxItem x) {
    final nom = x.nomAffiche;
    final ts = x.ts;
    final initiale = String.fromCharCodes(nom.runes.take(1)).toUpperCase();
    final etat = x.repondu
        ? 'Le bot a répondu'
        : x.traite
            ? 'Marqué comme traité'
            : 'En attente de réponse';
    return [
      Row(children: [
        CircleAvatar(
          radius: 22,
          backgroundColor: c.soft,
          child: Text(initiale, style: T.strong(c)),
        ),
        const SizedBox(width: 11),
        Expanded(
          child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
            Text(nom, style: T.strong(c).copyWith(fontSize: 16)),
            Text(
              x.estMessage ? 'Messenger' : 'Commentaire',
              style: T.caption(c),
            ),
          ]),
        ),
        if (ts != null)
          Text(relMs(ts.millisecondsSinceEpoch), style: T.caption(c)),
      ]),
      const SizedBox(height: 14),
      if (!x.estMessage && x.post.isNotEmpty) ...[
        Text(
          'Sur : ${x.post}',
          maxLines: 2,
          overflow: TextOverflow.ellipsis,
          style: T.caption(c),
        ),
        const SizedBox(height: 8),
      ],
      Align(
        alignment: Alignment.centerLeft,
        child: ConstrainedBox(
          constraints:
              BoxConstraints(maxWidth: MediaQuery.sizeOf(context).width * .86),
          child: Container(
            padding: const EdgeInsets.symmetric(horizontal: 13, vertical: 10),
            decoration: BoxDecoration(
              color: c.card,
              borderRadius: BorderRadius.circular(16),
              border: Border.all(color: c.line),
            ),
            child: Text(
              x.texte.isEmpty ? 'Pièce jointe ou texte absent' : x.texte,
              style: T.body(c),
            ),
          ),
        ),
      ),
      const SizedBox(height: 14),
      Container(
        padding: const EdgeInsets.all(11),
        decoration:
            BoxDecoration(color: c.soft, borderRadius: BorderRadius.circular(12)),
        child: Row(children: [
          Icon(x.repondu ? Icons.check_circle_outline : Icons.info_outline,
              size: 17, color: c.muted),
          const SizedBox(width: 8),
          Expanded(child: Text(etat, style: T.strong(c).copyWith(fontSize: 12.5))),
        ]),
      ),
      if (x.estMessage) ...[
        const SizedBox(height: 10),
        Text(
          'Le fil complet de la conversation reste dans Messenger. '
          'L’appli affiche le dernier message relevé par le bot.',
          style: T.caption(c),
        ),
      ],
      if (!x.repondu) ...[
        const SizedBox(height: 16),
        Press(
          onTap: onToggle,
          child: Container(
            height: 44,
            alignment: Alignment.center,
            decoration: BoxDecoration(
              color: x.traite ? c.card : c.accent,
              borderRadius: BorderRadius.circular(99),
              border: Border.all(color: x.traite ? c.line : c.accent),
            ),
            child: Text(
              x.traite ? 'Remettre à traiter' : 'Marquer traité',
              style: TextStyle(
                fontSize: 14,
                fontWeight: FontWeight.w800,
                color: x.traite ? c.ink : c.onAccent,
              ),
            ),
          ),
        ),
      ],
    ];
  }
}