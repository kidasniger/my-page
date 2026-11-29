import 'dart:async';

import 'package:cloud_firestore/cloud_firestore.dart';
import 'package:firebase_auth/firebase_auth.dart';

import 'facebook.dart';

/// Éléments écoutés en direct, et taille d'une page de pagination.
const int kPage = 50;

/// Publications lues pour le fil et les stats.
const int kPostsLus = 30;

/// Délais acceptés pour une publication programmée.
const Duration kProgMin = Duration(minutes: 15);
const Duration kProgMax = Duration(days: 30);

DateTime? _date(Object? v) => v is Timestamp ? v.toDate() : null;
int _int(Object? v) => v is num ? v.toInt() : 0;
String _txt(Object? v) => v is String ? v : '';

/// Jour UTC au format AAAA-MM-JJ (même convention que le bot).
String jourUtc(DateTime d) {
  final u = d.toUtc();
  String p(int n, [int w = 2]) => n.toString().padLeft(w, '0');
  return '${p(u.year, 4)}-${p(u.month)}-${p(u.day)}';
}

/// Élément de la boîte : users/{uid}/inbox/{pageId}__{c-ou-m}-{id}.
class InboxItem {
  final String id, pageId, type, texte, nom, post;
  final DateTime? ts;
  final bool repondu, traite;
  const InboxItem({
    required this.id,
    required this.pageId,
    required this.type,
    required this.texte,
    required this.nom,
    required this.post,
    required this.ts,
    required this.repondu,
    required this.traite,
  });

  factory InboxItem.fromMap(String id, Map<String, dynamic> m) => InboxItem(
        id: id,
        pageId: _txt(m['pageId']),
        type: m['type'] == 'msg' ? 'msg' : 'avis',
        texte: _txt(m['texte']),
        nom: _txt(m['nom']),
        post: _txt(m['post']),
        ts: _date(m['ts']),
        repondu: m['repondu'] == true,
        traite: m['traite'] == true,
      );

  bool get estMessage => type == 'msg';

  /// Attend encore une réponse : ni répondu par le bot, ni marqué traité.
  bool get aTraiter => !repondu && !traite;

  String get nomAffiche =>
      nom.isEmpty ? (estMessage ? 'Contact' : 'Abonné') : nom;
}

/// Publication récente de la Page : users/{uid}/posts/{pageId}__{post}.
class PostItem {
  final String id, pageId, texte;
  final DateTime? ts;
  final int reactions, commentaires, partages;
  const PostItem({
    required this.id,
    required this.pageId,
    required this.texte,
    required this.ts,
    required this.reactions,
    required this.commentaires,
    required this.partages,
  });

  factory PostItem.fromMap(String id, Map<String, dynamic> m) => PostItem(
        id: id,
        pageId: _txt(m['pageId']),
        texte: _txt(m['texte']),
        ts: _date(m['ts']),
        reactions: _int(m['reactions']),
        commentaires: _int(m['commentaires']),
        partages: _int(m['partages']),
      );
}

/// Élément de la file d'envoi : users/{uid}/file/{id} (créé par l'appli, traité par le bot).
class FileItem {
  final String id, pageId, type, message, photoUrl, programmeLe, status, erreur;
  final DateTime? creeLe;
  const FileItem({
    required this.id,
    required this.pageId,
    required this.type,
    required this.message,
    required this.photoUrl,
    required this.programmeLe,
    required this.status,
    required this.erreur,
    required this.creeLe,
  });

  factory FileItem.fromMap(String id, Map<String, dynamic> m) => FileItem(
        id: id,
        pageId: _txt(m['pageId']),
        type: m['type'] == 'photo' ? 'photo' : 'post',
        message: _txt(m['message']),
        photoUrl: _txt(m['photoUrl']),
        programmeLe: _txt(m['scheduledAt']),
        status: _txt(m['status']),
        erreur: _txt(m['erreur']),
        creeLe: _date(m['creeLe']),
      );

  bool get estPhoto => type == 'photo';
  bool get enAttente => status == 'pending' || status == 'scheduled';
  bool get enErreur => status == 'error';
  bool get publie => status == 'published' || status == 'done';
  DateTime? get programmeDate => DateTime.tryParse(programmeLe)?.toLocal();
}

/// Indicateurs d'un jour : users/{uid}/stats/{pageId}__{jour}.
class StatsJour {
  final String id, pageId, jour;
  final Map<String, num> valeurs;
  const StatsJour({
    required this.id,
    required this.pageId,
    required this.jour,
    required this.valeurs,
  });

  factory StatsJour.fromMap(String id, Map<String, dynamic> m) {
    final v = m['valeurs'];
    final out = <String, num>{};
    if (v is Map) {
      v.forEach((k, x) {
        if (x is num) out['$k'] = x;
      });
    }
    return StatsJour(
      id: id,
      pageId: _txt(m['pageId']),
      jour: _txt(m['jour']),
      valeurs: out,
    );
  }
}

/// Quota IA du jour : users/{uid}/quota/{pageId}__{jour}.
class QuotaJour {
  final int utilise, limite;
  const QuotaJour(this.utilise, this.limite);

  factory QuotaJour.fromMap(Map<String, dynamic> m) =>
      QuotaJour(_int(m['utilise']), _int(m['limite']));

  int get restant => (limite - utilise).clamp(0, limite).toInt();
  int get pct =>
      limite <= 0 ? 0 : (utilise * 100 / limite).clamp(0, 100).round();
}

/// Résultat d'une écoute ou d'une page : éléments, origine des données, curseur.
class LiteSnap<T> {
  final List<T> items;

  /// Vrai si les données viennent du cache du téléphone (pas de connexion).
  final bool horsLigne;

  /// Dernier document lu : curseur pour charger la page suivante.
  final DocumentSnapshot<Map<String, dynamic>>? dernier;

  /// Vrai s'il n'y a plus rien à charger après cette page.
  final bool fin;
  const LiteSnap(this.items,
      {this.horsLigne = false, this.dernier, this.fin = true});
}

/// Totaux sur les publications parues dans la période.
class ResumePeriode {
  final int publications, reactions, commentaires, partages;
  const ResumePeriode(
      this.publications, this.reactions, this.commentaires, this.partages);
}

/// Totaux des publications parues depuis [jours] jours.
ResumePeriode resumePeriode(
    List<PostItem> posts, int jours, DateTime maintenant) {
  final limite = maintenant.subtract(Duration(days: jours));
  var p = 0, r = 0, c = 0, s = 0;
  for (final x in posts) {
    final t = x.ts;
    if (t == null || t.isBefore(limite)) continue;
    p++;
    r += x.reactions;
    c += x.commentaires;
    s += x.partages;
  }
  return ResumePeriode(p, r, c, s);
}

/// Somme d'un indicateur du bot (ex. « reponses ») sur les [nbJours] derniers jours, aujourd'hui compris.
num sommeStats(
    List<StatsJour> jours, String cle, int nbJours, DateTime maintenant) {
  final debut = jourUtc(maintenant.subtract(Duration(days: nbJours - 1)));
  num total = 0;
  for (final j in jours) {
    if (j.jour.compareTo(debut) >= 0) total += j.valeurs[cle] ?? 0;
  }
  return total;
}

/// Contrôle d'une publication avant envoi : texte du problème, ou null si tout est correct.
String? erreurFile({
  required String message,
  String photoUrl = '',
  DateTime? programmeLe,
  DateTime? maintenant,
}) {
  final texte = message.trim();
  final photo = photoUrl.trim();
  if (photo.isEmpty && texte.isEmpty) return 'Écrivez un texte pour publier.';
  if (texte.length > 5000) return 'Texte trop long (5000 caractères au plus).';
  if (photo.isNotEmpty && !photo.startsWith('https://')) {
    return 'Adresse de la photo invalide.';
  }
  if (photo.length > 1000) return 'Adresse de la photo trop longue.';
  if (programmeLe != null) {
    final delai = programmeLe.difference(maintenant ?? DateTime.now());
    if (delai < kProgMin) return "Programmez au moins 15 minutes à l'avance.";
    if (delai > kProgMax) return 'Programmez dans les 30 jours au plus.';
  }
  return null;
}

/// Heure de programmation au format attendu par le bot : UTC, à la minute.
String heureProgrammee(DateTime d) {
  final t = d.toUtc();
  return DateTime.utc(t.year, t.month, t.day, t.hour, t.minute)
      .toIso8601String();
}

/// Accès Firestore des écrans Lite. Les règles de sécurité font foi côté serveur.
class LiteData {
  static const _delai = Duration(seconds: 15);
  static const _pasConnecte = FbError("Vous n'êtes pas connecté.");

  static DocumentReference<Map<String, dynamic>>? _user() {
    final u = FirebaseAuth.instance.currentUser;
    return u == null
        ? null
        : FirebaseFirestore.instance.collection('users').doc(u.uid);
  }

  static Query<Map<String, dynamic>>? _liste(String nom, String tri,
          [int limite = kPage]) =>
      _user()
          ?.collection(nom)
          .orderBy(tri, descending: true)
          .limit(limite);

  static LiteSnap<T> _lot<T>(
    QuerySnapshot<Map<String, dynamic>> s,
    String pageId,
    int limite,
    T Function(String id, Map<String, dynamic> m) lire,
    String Function(T x) pageDe,
  ) {
    final items = <T>[];
    for (final d in s.docs) {
      final x = lire(d.id, d.data());
      if (pageDe(x) == pageId) items.add(x);
    }
    return LiteSnap<T>(
      items,
      horsLigne: s.metadata.isFromCache,
      dernier: s.docs.isEmpty ? null : s.docs.last,
      fin: s.docs.length < limite,
    );
  }

  static Stream<LiteSnap<T>> _flux<T>(
    String collection,
    String tri,
    int limite,
    String pageId,
    T Function(String id, Map<String, dynamic> m) lire,
    String Function(T x) pageDe,
  ) {
    final q = _liste(collection, tri, limite);
    if (q == null) return Stream<LiteSnap<T>>.error(_pasConnecte);
    return q
        .snapshots(includeMetadataChanges: true)
        .map((s) => _lot(s, pageId, limite, lire, pageDe));
  }

  /// Boîte en direct : les 50 derniers éléments, du plus récent au plus ancien.
  static Stream<LiteSnap<InboxItem>> watchInbox(String pageId) => _flux(
      'inbox', 'ts', kPage, pageId, InboxItem.fromMap, (x) => x.pageId);

  /// Un élément de la boîte, en direct (null : supprimé ou introuvable).
  static Stream<InboxItem?> watchInboxItem(String id) {
    final u = _user();
    if (u == null) return Stream<InboxItem?>.error(_pasConnecte);
    return u.collection('inbox').doc(id).snapshots().map((s) =>
        s.exists ? InboxItem.fromMap(s.id, s.data() ?? const {}) : null);
  }

  /// Page suivante de la boîte, après le curseur [apres] (pas d'écoute en direct).
  static Future<LiteSnap<InboxItem>> plusInbox(String pageId,
      DocumentSnapshot<Map<String, dynamic>> apres) async {
    final q = _liste('inbox', 'ts');
    if (q == null) throw _pasConnecte;
    try {
      final s = await q.startAfterDocument(apres).get().timeout(_delai);
      return _lot(s, pageId, kPage, InboxItem.fromMap, (x) => x.pageId);
    } catch (e) {
      throw FbError(messageErreur(e));
    }
  }

  /// Dernières publications de la Page (30 au plus).
  static Stream<LiteSnap<PostItem>> watchPosts(String pageId) => _flux(
      'posts', 'ts', kPostsLus, pageId, PostItem.fromMap, (x) => x.pageId);

  /// File d'envoi : les 50 derniers éléments créés.
  static Stream<LiteSnap<FileItem>> watchFile(String pageId) => _flux(
      'file', 'creeLe', kPage, pageId, FileItem.fromMap, (x) => x.pageId);

  /// Indicateurs du bot sur les 30 derniers jours.
  static Stream<LiteSnap<StatsJour>> watchStats(String pageId) => _flux(
      'stats', 'jour', 30, pageId, StatsJour.fromMap, (x) => x.pageId);

  /// Quota IA d'aujourd'hui (UTC). Null : aucune utilisation encore aujourd'hui.
  /// Le flux vise le jour de l'appel : il est recréé à chaque ouverture de l'écran.
  static Stream<QuotaJour?> watchQuota(String pageId, {DateTime? maintenant}) {
    final u = _user();
    if (u == null) return Stream<QuotaJour?>.error(_pasConnecte);
    final id = '${pageId}__${jourUtc(maintenant ?? DateTime.now())}';
    return u.collection('quota').doc(id).snapshots().map(
        (s) => s.exists ? QuotaJour.fromMap(s.data() ?? const {}) : null);
  }

  /// Marque un élément de la boîte comme traité (ou non).
  static Future<void> marquerTraite(String id, bool traite) =>
      _guard(() async {
        final u = _user();
        if (u == null) throw _pasConnecte;
        await u
            .collection('inbox')
            .doc(id)
            .update({'traite': traite}).timeout(_delai);
      }, enAttenteOk: true);

  /// Ajoute une publication à la file du bot : texte seul, ou photo (adresse https publique).
  /// [programmeLe] vide : publication dès le prochain cycle.
  static Future<void> creerFile({
    required String pageId,
    required String message,
    String photoUrl = '',
    DateTime? programmeLe,
  }) =>
      _guard(() async {
        final u = _user();
        if (u == null) throw _pasConnecte;
        final texte = message.trim();
        final photo = photoUrl.trim();
        final probleme = erreurFile(
            message: texte, photoUrl: photo, programmeLe: programmeLe);
        if (probleme != null) throw FbError(probleme);
        final quand =
            programmeLe == null ? null : heureProgrammee(programmeLe);
        await u.collection('file').add({
          'pageId': pageId,
          'type': photo.isEmpty ? 'post' : 'photo',
          'message': texte,
          if (photo.isNotEmpty) 'photoUrl': photo,
          'scheduledAt': ?quand,
          'status': 'pending',
          'creeLe': FieldValue.serverTimestamp(),
        }).timeout(_delai);
      }, enAttenteOk: true);

  /// Retire un élément de la file (annuler une publication en attente).
  static Future<void> supprimerFile(String id) => _guard(() async {
        final u = _user();
        if (u == null) throw _pasConnecte;
        await u.collection('file').doc(id).delete().timeout(_delai);
      }, enAttenteOk: true);

  /// Message clair pour l'utilisateur, jamais de détail technique ni de donnée.
  static String messageErreur(Object e) {
    if (e is FbError) return e.message;
    if (e is TimeoutException) {
      return 'Connexion trop lente. Vérifiez internet.';
    }
    if (e is FirebaseException) {
      switch (e.code) {
        case 'permission-denied':
          return 'Droits insuffisants. Reconnectez-vous ou vérifiez que la Page est liée à ce compte.';
        case 'unavailable':
          return 'Pas de connexion internet.';
        case 'unauthenticated':
          return 'Session expirée. Reconnectez-vous.';
        case 'not-found':
          return 'Élément introuvable. Il a peut-être été supprimé.';
        default:
          return 'Données indisponibles (${e.code}).';
      }
    }
    return 'Une erreur est survenue. Réessayez.';
  }

  /// Exécute une écriture. Hors ligne, Firestore garde l'écriture et l'envoie au retour d'internet :
  /// avec [enAttenteOk], un délai dépassé n'est donc pas une erreur.
  static Future<void> _guard(Future<void> Function() f,
      {bool enAttenteOk = false}) async {
    try {
      await f();
    } on TimeoutException {
      if (enAttenteOk) return;
      throw const FbError('Connexion trop lente. Vérifiez internet.');
    } on FbError {
      rethrow;
    } catch (e) {
      throw FbError(messageErreur(e));
    }
  }
}
