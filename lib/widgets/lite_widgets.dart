import 'package:flutter/material.dart';

import '../core/lite_data.dart';
import '../core/page_link.dart' show PageEtat;
import '../core/palette.dart';
import '../core/util.dart';
import '../ui/common.dart';

/// Texte du bandeau affiché quand les données viennent du cache du téléphone.
const String kTexteHorsLigne = 'Hors ligne · données enregistrées sur ce téléphone';

/// « 1 réaction », « 12 commentaires » : pluriel selon le nombre.
String compteurTexte(int n, String mot) => '${nf(n)} $mot${n > 1 ? 's' : ''}';

/// Libellé de l'état du bot, d'après l'état de la Page liée.
String libelleEtat(PageEtat e) => switch (e) {
      PageEtat.active => 'Bot actif',
      PageEtat.attente => 'Connexion en cours',
      PageEtat.erreur => 'Erreur de connexion',
      PageEtat.deconnexion => 'Déconnexion en cours',
      PageEtat.deconnectee => 'Page déconnectée',
    };

/// Texte du quota IA du jour : « 3 / 20 », ou « Aucune aujourd'hui » sans document.
String quotaTexte(QuotaJour? q) {
  if (q == null) return "Aucune aujourd'hui";
  if (q.limite <= 0) return '${q.utilise}';
  return '${q.utilise} / ${q.limite}';
}

/// Bandeau « hors ligne » : invisible quand [visible] est faux.
class LiteHorsLigne extends StatelessWidget {
  final bool visible;
  const LiteHorsLigne(this.visible, {super.key});

  @override
  Widget build(BuildContext context) {
    if (!visible) return const SizedBox.shrink();
    final c = context.p;
    return Padding(
      padding: const EdgeInsets.fromLTRB(14, 4, 14, 4),
      child: Container(
        width: double.infinity,
        padding: const EdgeInsets.symmetric(horizontal: 11, vertical: 7),
        decoration: BoxDecoration(
          color: c.soft,
          borderRadius: BorderRadius.circular(10),
          border: Border.all(color: c.line),
        ),
        child: Row(
          children: [
            Icon(Icons.cloud_off_outlined, size: 14, color: c.muted),
            const SizedBox(width: 8),
            Expanded(
              child: Text(
                kTexteHorsLigne,
                style: T.caption(c).copyWith(fontSize: 11),
              ),
            ),
          ],
        ),
      ),
    );
  }
}

/// Publication du fil : texte et compteurs (pas de commentaires dans la version Lite).
class LitePostCard extends StatelessWidget {
  final PostItem post;
  final String pageName;
  const LitePostCard({super.key, required this.post, required this.pageName});

  @override
  Widget build(BuildContext context) {
    final c = context.p;
    final nom = pageName.trim();
    final initiale =
        nom.isEmpty ? 'P' : String.fromCharCodes(nom.runes.take(1)).toUpperCase();
    final ts = post.ts;
    final quand = ts == null ? '' : relMs(ts.millisecondsSinceEpoch);
    final vide = post.texte.trim().isEmpty;
    return KCard(
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Row(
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
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Text(
                      nom.isEmpty ? 'Ma Page' : nom,
                      maxLines: 1,
                      overflow: TextOverflow.ellipsis,
                      style: T.strong(c),
                    ),
                    if (quand.isNotEmpty) Text(quand, style: T.caption(c)),
                  ],
                ),
              ),
            ],
          ),
          const SizedBox(height: 10),
          Text(
            vide ? 'Publication sans texte' : post.texte,
            style: vide ? T.caption(c) : T.body(c),
          ),
          const KDivider(),
          Row(
            children: [
              _compteur(c, Icons.favorite_border_rounded,
                  compteurTexte(post.reactions, 'réaction')),
              _compteur(c, Icons.mode_comment_outlined,
                  compteurTexte(post.commentaires, 'commentaire')),
              _compteur(c, Icons.share_outlined,
                  compteurTexte(post.partages, 'partage')),
            ],
          ),
        ],
      ),
    );
  }

  Widget _compteur(Palette c, IconData icone, String texte) => Expanded(
        child: Row(
          mainAxisAlignment: MainAxisAlignment.center,
          children: [
            Icon(icone, size: 15, color: c.muted),
            const SizedBox(width: 5),
            Flexible(
              child: Text(
                texte,
                maxLines: 1,
                overflow: TextOverflow.ellipsis,
                style: T.caption(c).copyWith(fontSize: 11.5),
              ),
            ),
          ],
        ),
      );
}

/// État du bot : Page liée, réponses automatiques et quota IA du jour.
class BotEtatCard extends StatelessWidget {
  final PageEtat etat;
  final String message;
  final bool? reponsesAuto;
  final QuotaJour? quota;
  final VoidCallback? onTap;
  const BotEtatCard({
    super.key,
    required this.etat,
    this.message = '',
    this.reponsesAuto,
    this.quota,
    this.onTap,
  });

  @override
  Widget build(BuildContext context) {
    final c = context.p;
    final actif = etat == PageEtat.active;
    final auto = reponsesAuto;
    return Press(
      onTap: onTap,
      child: KCard(
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Row(
              children: [
                Container(
                  width: 10,
                  height: 10,
                  decoration: BoxDecoration(
                    color: actif ? c.accent : c.muted,
                    shape: BoxShape.circle,
                  ),
                ),
                const SizedBox(width: 10),
                Expanded(child: Text(libelleEtat(etat), style: T.strong(c))),
                if (actif && auto != null)
                  StatusChip(auto ? 'Réponses auto' : 'Auto coupées',
                      kind: auto ? 1 : 0),
              ],
            ),
            if (etat == PageEtat.erreur && message.isNotEmpty) ...[
              const SizedBox(height: 6),
              Text(message, style: T.caption(c)),
            ],
            if (actif) ...[
              const SizedBox(height: 14),
              Row(
                children: [
                  Expanded(child: Text('Réponses IA du jour', style: T.caption(c))),
                  Text(quotaTexte(quota), style: T.strong(c)),
                ],
              ),
              const SizedBox(height: 8),
              ClipRRect(
                borderRadius: BorderRadius.circular(99),
                child: LinearProgressIndicator(
                  value: (quota?.pct ?? 0) / 100,
                  minHeight: 5,
                  backgroundColor: c.line,
                  valueColor: AlwaysStoppedAnimation(c.accent),
                ),
              ),
            ],
          ],
        ),
      ),
    );
  }
}
