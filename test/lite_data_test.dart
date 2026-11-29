import 'dart:async';

import 'package:cloud_firestore/cloud_firestore.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:my_page/core/facebook.dart';
import 'package:my_page/core/lite_data.dart';

Timestamp _t(DateTime d) => Timestamp.fromDate(d);

PostItem _post(String id, DateTime? ts, {int r = 0, int c = 0, int s = 0}) =>
    PostItem(
      id: id,
      pageId: '1234567',
      texte: 't',
      ts: ts,
      reactions: r,
      commentaires: c,
      partages: s,
    );

StatsJour _jour(String jour, num reponses) => StatsJour(
      id: 'x',
      pageId: '1234567',
      jour: jour,
      valeurs: {'reponses': reponses},
    );

void main() {
  test('constantes : 50 éléments, 30 publications, 15 minutes à 30 jours', () {
    expect(kPage, 50);
    expect(kPostsLus, 30);
    expect(kProgMin, const Duration(minutes: 15));
    expect(kProgMax, const Duration(days: 30));
  });

  test('jourUtc : jour UTC au format du bot', () {
    expect(jourUtc(DateTime.utc(2026, 11, 5, 23, 59)), '2026-11-05');
    expect(jourUtc(DateTime.utc(2026, 1, 2).toLocal()), '2026-01-02');
    expect(jourUtc(DateTime.utc(999, 3, 4)), '0999-03-04');
  });

  test('boîte : un avis complet', () {
    final i = InboxItem.fromMap('1234567__c-9', {
      'pageId': '1234567',
      'type': 'avis',
      'texte': 'Prix ?',
      'nom': 'Awa',
      'post': 'Pagnes',
      'ts': _t(DateTime.utc(2026, 11, 1, 10)),
      'repondu': false,
    });
    expect(i.estMessage, isFalse);
    expect(i.nomAffiche, 'Awa');
    expect(i.texte, 'Prix ?');
    expect(i.post, 'Pagnes');
    expect(i.ts!.toUtc(), DateTime.utc(2026, 11, 1, 10));
    expect(i.aTraiter, isTrue);
  });

  test('boîte : document vide ou inconnu, valeurs sûres', () {
    final vide = InboxItem.fromMap('x', const {});
    expect(vide.type, 'avis');
    expect(vide.nomAffiche, 'Abonné');
    expect(vide.ts, isNull);
    expect(vide.aTraiter, isTrue);
    expect(InboxItem.fromMap('x', {'type': 'msg'}).nomAffiche, 'Contact');
    expect(InboxItem.fromMap('x', {'type': 'admin'}).type, 'avis');
    expect(InboxItem.fromMap('x', {'texte': 12}).texte, '');
  });

  test('boîte : à traiter seulement si ni répondu ni traité', () {
    expect(InboxItem.fromMap('x', {'repondu': true}).aTraiter, isFalse);
    expect(InboxItem.fromMap('x', {'traite': true}).aTraiter, isFalse);
    expect(InboxItem.fromMap('x', {'repondu': 'true'}).aTraiter, isTrue);
  });

  test('publication : compteurs invalides ramenés à 0', () {
    final p = PostItem.fromMap('p', {
      'pageId': '1234567',
      'texte': 'Bonjour',
      'reactions': 'x',
      'commentaires': 2.0,
      'partages': 3,
    });
    expect((p.reactions, p.commentaires, p.partages), (0, 2, 3));
    expect(p.ts, isNull);
  });

  test('file : statuts, photo et date de programmation', () {
    final a = FileItem.fromMap('f', {
      'pageId': '1234567',
      'type': 'photo',
      'message': 'Photo',
      'photoUrl': 'https://exemple.com/a.jpg',
      'scheduledAt': '2026-12-01T10:00:00.000Z',
      'status': 'pending',
    });
    expect(a.estPhoto, isTrue);
    expect(a.enAttente, isTrue);
    expect(a.programmeDate!.toUtc(), DateTime.utc(2026, 12, 1, 10));
    expect(FileItem.fromMap('f', {'status': 'scheduled'}).enAttente, isTrue);
    expect(FileItem.fromMap('f', {'status': 'error'}).enErreur, isTrue);
    expect(FileItem.fromMap('f', {'status': 'published'}).publie, isTrue);
    expect(FileItem.fromMap('f', {'status': 'done'}).publie, isTrue);
    expect(FileItem.fromMap('f', {'scheduledAt': 'pas une date'}).programmeDate,
        isNull);
    expect(FileItem.fromMap('f', const {}).type, 'post');
  });

  test('stats : seuls les nombres sont gardés', () {
    final s = StatsJour.fromMap('s', {
      'pageId': '1234567',
      'jour': '2026-11-30',
      'valeurs': {'reponses': 3, 'x': 'a', 'y': 1.5},
    });
    expect(s.valeurs, {'reponses': 3, 'y': 1.5});
    expect(StatsJour.fromMap('s', const {}).valeurs, isEmpty);
  });

  test('quota : pourcentage et restant', () {
    expect(const QuotaJour(3, 10).pct, 30);
    expect(const QuotaJour(3, 10).restant, 7);
    expect(const QuotaJour(12, 10).pct, 100);
    expect(const QuotaJour(12, 10).restant, 0);
    expect(const QuotaJour(0, 0).pct, 0);
    expect(const QuotaJour(0, 0).restant, 0);
    final q = QuotaJour.fromMap(const {});
    expect((q.utilise, q.limite), (0, 0));
  });

  test('LiteSnap : valeurs par défaut', () {
    const s = LiteSnap<int>([1]);
    expect(s.horsLigne, isFalse);
    expect(s.fin, isTrue);
    expect(s.dernier, isNull);
  });

  test('résumé : publications parues dans la période seulement', () {
    final maintenant = DateTime.utc(2026, 11, 30);
    final posts = [
      _post('a', DateTime.utc(2026, 11, 28), r: 5, c: 2, s: 1),
      _post('b', DateTime.utc(2026, 11, 20), r: 3, c: 1),
      _post('c', DateTime.utc(2026, 10, 21), r: 9, c: 9, s: 9),
      _post('d', null, r: 7),
    ];
    final s7 = resumePeriode(posts, 7, maintenant);
    expect((s7.publications, s7.reactions, s7.commentaires, s7.partages),
        (1, 5, 2, 1));
    final s30 = resumePeriode(posts, 30, maintenant);
    expect((s30.publications, s30.reactions, s30.commentaires, s30.partages),
        (2, 8, 3, 1));
    final vide = resumePeriode(const [], 7, maintenant);
    expect((vide.publications, vide.reactions), (0, 0));
  });

  test('stats du bot : somme sur 1, 7 et 30 jours', () {
    final jours = [
      _jour('2026-11-30', 4),
      _jour('2026-11-29', 2),
      _jour('2026-11-20', 10),
    ];
    final maintenant = DateTime.utc(2026, 11, 30, 12);
    expect(sommeStats(jours, 'reponses', 1, maintenant), 4);
    expect(sommeStats(jours, 'reponses', 7, maintenant), 6);
    expect(sommeStats(jours, 'reponses', 30, maintenant), 16);
    expect(sommeStats(jours, 'autre', 30, maintenant), 0);
  });

  test('publication : contrôle du texte et de la photo', () {
    expect(erreurFile(message: 'Bonjour'), isNull);
    expect(erreurFile(message: '   '), 'Écrivez un texte pour publier.');
    expect(
        erreurFile(message: '', photoUrl: 'https://exemple.com/a.jpg'), isNull);
    expect(erreurFile(message: 'x' * 5000), isNull);
    expect(erreurFile(message: 'x' * 5001), contains('trop long'));
    expect(erreurFile(message: 'a', photoUrl: 'http://exemple.com/a.jpg'),
        'Adresse de la photo invalide.');
    expect(erreurFile(message: 'a', photoUrl: 'https://${'a' * 1000}'),
        contains('trop longue'));
  });

  test('publication : programmation de 15 minutes à 30 jours', () {
    final maintenant = DateTime.utc(2026, 11, 29, 10);
    String? essai(Duration d) => erreurFile(
        message: 'Bonjour', programmeLe: maintenant.add(d), maintenant: maintenant);
    expect(essai(const Duration(minutes: 14)), contains('15 minutes'));
    expect(essai(const Duration(minutes: 15)), isNull);
    expect(essai(const Duration(days: 30)), isNull);
    expect(essai(const Duration(days: 30, minutes: 1)), contains('30 jours'));
    expect(essai(const Duration(minutes: -5)), contains('15 minutes'));
  });

  test('heure de programmation : UTC, à la minute', () {
    expect(heureProgrammee(DateTime.utc(2026, 12, 1, 10, 30, 45, 123)),
        '2026-12-01T10:30:00.000Z');
    expect(heureProgrammee(DateTime.parse('2026-12-01T10:30:00+01:00')),
        '2026-12-01T09:30:00.000Z');
  });

  test('erreurs : messages clairs, aucun détail technique', () {
    expect(LiteData.messageErreur(const FbError('Message')), 'Message');
    expect(LiteData.messageErreur(TimeoutException('x')),
        'Connexion trop lente. Vérifiez internet.');
    FirebaseException fe(String code) => FirebaseException(
        plugin: 'cloud_firestore', code: code, message: 'DETAIL-SECRET');
    expect(LiteData.messageErreur(fe('permission-denied')),
        contains('Droits insuffisants'));
    expect(LiteData.messageErreur(fe('unavailable')),
        'Pas de connexion internet.');
    expect(LiteData.messageErreur(fe('unauthenticated')),
        'Session expirée. Reconnectez-vous.');
    expect(LiteData.messageErreur(fe('not-found')), contains('introuvable'));
    expect(LiteData.messageErreur(fe('abc')), 'Données indisponibles (abc).');
    expect(LiteData.messageErreur(Exception('boom')),
        'Une erreur est survenue. Réessayez.');
    for (final c in ['permission-denied', 'unavailable', 'abc']) {
      expect(LiteData.messageErreur(fe(c)), isNot(contains('DETAIL-SECRET')));
    }
  });
}
