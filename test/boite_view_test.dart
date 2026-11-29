import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:my_page/core/lite_data.dart';
import 'package:my_page/screens/boite.dart';
import 'package:my_page/screens/conversation_detail.dart';
import 'package:my_page/ui/common.dart';
import 'package:my_page/widgets/lite_widgets.dart';

InboxItem _item(
  String id, {
  String nom = 'Awa',
  String texte = 'Bonjour',
  String post = '',
  bool msg = false,
  bool repondu = false,
  bool traite = false,
  DateTime? ts,
}) =>
    InboxItem(
      id: id,
      pageId: '1234567',
      type: msg ? 'msg' : 'avis',
      texte: texte,
      nom: nom,
      post: post,
      ts: ts,
      repondu: repondu,
      traite: traite,
    );

Future<void> _monte(WidgetTester t, Widget w) async {
  t.view.physicalSize = const Size(800, 4000);
  t.view.devicePixelRatio = 1;
  addTearDown(t.view.reset);
  await t.pumpWidget(const SizedBox.shrink());
  await t.pumpWidget(MaterialApp(home: Scaffold(body: w)));
  await t.pump();
}

void main() {
  final t0 = DateTime.utc(2026, 11, 29, 10);

  test('filtres : à traiter, avis, messages', () {
    final liste = [
      _item('a'),
      _item('b', msg: true),
      _item('c', repondu: true),
      _item('d', traite: true),
    ];
    expect(filtrerBoite(liste, 0, '').length, 4);
    expect(filtrerBoite(liste, 1, '').map((x) => x.id), ['a', 'b']);
    expect(filtrerBoite(liste, 2, '').map((x) => x.id), ['a', 'c', 'd']);
    expect(filtrerBoite(liste, 3, '').map((x) => x.id), ['b']);
  });

  test('recherche : nom, texte et publication, sans tenir compte des majuscules',
      () {
    final liste = [
      _item('a', nom: 'Fatou', texte: 'Quel prix ?'),
      _item('b', nom: 'Moussa', texte: 'Merci', post: 'Pagnes bazin'),
    ];
    expect(filtrerBoite(liste, 0, 'FATOU').map((x) => x.id), ['a']);
    expect(filtrerBoite(liste, 0, 'prix').map((x) => x.id), ['a']);
    expect(filtrerBoite(liste, 0, 'bazin').map((x) => x.id), ['b']);
    expect(filtrerBoite(liste, 0, 'zzz'), isEmpty);
    expect(filtrerBoite(liste, 0, '   ').length, 2);
  });

  test('tri : du plus récent au plus ancien, sans date en dernier', () {
    final liste = [
      _item('sans'),
      _item('vieux', ts: t0.subtract(const Duration(days: 2))),
      _item('neuf', ts: t0),
    ];
    expect(filtrerBoite(liste, 0, '').map((x) => x.id), ['neuf', 'vieux', 'sans']);
  });

  test('avecTraite : seul l\'état traité change', () {
    final x = _item('a', nom: 'Awa', texte: 'Salut', post: 'P', ts: t0);
    final y = avecTraite(x, true);
    expect(y.traite, isTrue);
    expect(y.aTraiter, isFalse);
    expect((y.id, y.nom, y.texte, y.post, y.ts), (x.id, x.nom, x.texte, x.post, x.ts));
  });

  testWidgets('boîte : chargement', (t) async {
    await _monte(t, const BoiteView(items: [], chargee: false));
    expect(find.byType(KSkeleton), findsWidgets);
    expect(find.text('Boîte vide pour ce filtre.'), findsNothing);
  });

  testWidgets('boîte : aucune Page liée', (t) async {
    await _monte(
        t, const BoiteView(items: [], chargee: true, aucunePage: true));
    expect(find.text('Aucune Page liée.'), findsOneWidget);
  });

  testWidgets('boîte : sections à traiter et plus tôt', (t) async {
    await _monte(
      t,
      BoiteView(
        chargee: true,
        items: [
          _item('a', nom: 'Awa', texte: 'Prix ?', ts: t0),
          _item('b', nom: 'Binta', texte: 'Merci', repondu: true, ts: t0),
          _item('c', nom: 'Chaka', texte: 'Ok', traite: true, ts: t0),
        ],
      ),
    );
    expect(find.text('À TRAITER'), findsOneWidget);
    expect(find.text('PLUS TÔT'), findsOneWidget);
    expect(find.text('Awa'), findsOneWidget);
    expect(find.text('Binta'), findsOneWidget);
    expect(find.text('Chaka'), findsOneWidget);
    expect(find.text('Répondu'), findsOneWidget);
  });

  testWidgets('boîte : filtre initial avis depuis l\'accueil', (t) async {
    await _monte(
      t,
      BoiteView(
        chargee: true,
        filtreInitial: 1,
        items: [
          _item('a', nom: 'Awa'),
          _item('b', nom: 'Binta', msg: true),
        ],
      ),
    );
    expect(find.text('Awa'), findsOneWidget);
    expect(find.text('Binta'), findsNothing);
  });

  testWidgets('boîte : filtre initial messages depuis l\'accueil', (t) async {
    await _monte(
      t,
      BoiteView(
        chargee: true,
        filtreInitial: 2,
        items: [
          _item('a', nom: 'Awa'),
          _item('b', nom: 'Binta', msg: true),
        ],
      ),
    );
    expect(find.text('Awa'), findsNothing);
    expect(find.text('Binta'), findsOneWidget);
  });

  testWidgets('boîte vide et recherche sans résultat', (t) async {
    await _monte(t, const BoiteView(items: [], chargee: true));
    expect(find.text('Boîte vide pour ce filtre.'), findsOneWidget);
    await _monte(
      t,
      BoiteView(
        chargee: true,
        rechercheInitiale: 'zzz',
        items: [_item('a')],
      ),
    );
    expect(find.text('Aucun résultat.'), findsOneWidget);
  });

  testWidgets('boîte : hors ligne et erreur de droits', (t) async {
    await _monte(
      t,
      BoiteView(
        chargee: true,
        horsLigne: true,
        erreur: 'Droits insuffisants. Reconnectez-vous.',
        items: [_item('a')],
      ),
    );
    expect(find.text(kTexteHorsLigne), findsOneWidget);
    expect(find.textContaining('Droits insuffisants'), findsOneWidget);
  });

  testWidgets('boîte : ouvrir une ligne et marquer traité', (t) async {
    InboxItem? ouvert, bascule;
    await _monte(
      t,
      BoiteView(
        chargee: true,
        items: [_item('a', nom: 'Awa', texte: 'Quel prix ?')],
        onOpen: (x) => ouvert = x,
        onToggle: (x) => bascule = x,
      ),
    );
    await t.tap(find.text('Quel prix ?'));
    await t.pump();
    expect(ouvert?.id, 'a');
    await t.tap(find.byIcon(Icons.radio_button_unchecked_rounded));
    await t.pump();
    expect(bascule?.id, 'a');
  });

  testWidgets('boîte : un avis déjà répondu n\'a pas de bouton traité', (t) async {
    await _monte(
      t,
      BoiteView(chargee: true, items: [_item('a', repondu: true)]),
    );
    expect(find.text('Répondu'), findsOneWidget);
    expect(find.byIcon(Icons.radio_button_unchecked_rounded), findsNothing);
    expect(find.byIcon(Icons.check_circle_rounded), findsNothing);
  });

  testWidgets('boîte : charger plus', (t) async {
    var plus = 0;
    await _monte(
      t,
      BoiteView(
        chargee: true,
        fin: false,
        items: [_item('a')],
        onPlus: () => plus++,
      ),
    );
    await t.tap(find.text('Charger plus'));
    await t.pump();
    expect(plus, 1);
    await _monte(
      t,
      BoiteView(chargee: true, fin: true, items: [_item('a')]),
    );
    expect(find.text('Charger plus'), findsNothing);
  });

  testWidgets('détail : avis à traiter', (t) async {
    var n = 0;
    await _monte(
      t,
      ConversationView(
        chargee: true,
        item: _item('a',
            nom: 'Awa', texte: 'Quel prix ?', post: 'Pagnes', ts: t0),
        onToggle: () => n++,
      ),
    );
    expect(find.text('Awa'), findsOneWidget);
    expect(find.text('Commentaire'), findsOneWidget);
    expect(find.text('Sur : Pagnes'), findsOneWidget);
    expect(find.text('Quel prix ?'), findsOneWidget);
    expect(find.text('En attente de réponse'), findsOneWidget);
    await t.tap(find.text('Marquer traité'));
    await t.pump();
    expect(n, 1);
  });

  testWidgets('détail : traité et répondu', (t) async {
    await _monte(
      t,
      ConversationView(chargee: true, item: _item('a', traite: true)),
    );
    expect(find.text('Marqué comme traité'), findsOneWidget);
    expect(find.text('Remettre à traiter'), findsOneWidget);
    await _monte(
      t,
      ConversationView(chargee: true, item: _item('a', repondu: true)),
    );
    expect(find.text('Le bot a répondu'), findsOneWidget);
    expect(find.text('Marquer traité'), findsNothing);
    expect(find.text('Remettre à traiter'), findsNothing);
  });

  testWidgets('détail : message Messenger, supprimé, erreur, chargement', (t) async {
    await _monte(
      t,
      ConversationView(chargee: true, item: _item('m', msg: true)),
    );
    expect(find.text('Messenger'), findsOneWidget);
    expect(find.textContaining('Le fil complet'), findsOneWidget);
    await _monte(t, const ConversationView(chargee: true, item: null));
    expect(find.textContaining('n’est plus présente'), findsOneWidget);
    await _monte(
      t,
      const ConversationView(
        chargee: true,
        item: null,
        erreur: 'Droits insuffisants. Reconnectez-vous.',
      ),
    );
    expect(find.textContaining('Droits insuffisants'), findsOneWidget);
    expect(find.textContaining('n’est plus présente'), findsNothing);
    await _monte(t, const ConversationView(chargee: false, item: null));
    expect(find.byType(KSkeleton), findsOneWidget);
  });
}