import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:my_page/core/lite_data.dart';
import 'package:my_page/core/page_link.dart';
import 'package:my_page/screens/home.dart';
import 'package:my_page/ui/common.dart';
import 'package:my_page/widgets/lite_widgets.dart';

InboxItem _item(String id,
        {bool msg = false, bool repondu = false, bool traite = false}) =>
    InboxItem(
      id: id,
      pageId: '1234567',
      type: msg ? 'msg' : 'avis',
      texte: 'Bonjour',
      nom: '',
      post: '',
      ts: null,
      repondu: repondu,
      traite: traite,
    );

PostItem _post(String id, String texte, {int r = 0, int c = 0, int s = 0}) =>
    PostItem(
      id: id,
      pageId: '1234567',
      texte: texte,
      ts: DateTime.now().subtract(const Duration(days: 1)),
      reactions: r,
      commentaires: c,
      partages: s,
    );

const _active = LinkedPage('1234567', 'Ma Boutique', PageEtat.active, '');

Future<void> _monte(WidgetTester t, HomeView v) async {
  t.view.physicalSize = const Size(800, 4000);
  t.view.devicePixelRatio = 1;
  addTearDown(t.view.reset);
  await t.pumpWidget(MaterialApp(home: Scaffold(body: v)));
  await t.pump();
}

void main() {
  test('boîte : éléments à traiter par type, avec le cas 50+', () {
    final vide = resumeBoite(null);
    expect((vide.avis, vide.messages, vide.plus), (0, 0, false));
    final r = resumeBoite(LiteSnap<InboxItem>([
      _item('a'),
      _item('b'),
      _item('c', repondu: true),
      _item('d', traite: true),
      _item('e', msg: true),
    ]));
    expect((r.avis, r.messages, r.plus), (2, 1, false));
    final p = resumeBoite(LiteSnap<InboxItem>([_item('a')], fin: false));
    expect(p.plus, isTrue);
  });

  testWidgets('chargement : squelettes, rien d\'autre', (t) async {
    await _monte(t, const HomeView(page: null, pageChargee: false));
    expect(find.byType(KSkeleton), findsWidgets);
    expect(find.text('Aucune Page liée.'), findsNothing);
  });

  testWidgets('aucune Page liée', (t) async {
    await _monte(t, const HomeView(page: null, pageChargee: true));
    expect(find.text('Aucune Page liée.'), findsOneWidget);
  });

  testWidgets('Page active : état, quota, réponses auto et fil', (t) async {
    await _monte(
      t,
      HomeView(
        page: _active,
        pageChargee: true,
        posts: LiteSnap<PostItem>([_post('p1', 'Nouveaux pagnes', r: 5, c: 2, s: 1)]),
        inbox: LiteSnap<InboxItem>([_item('a'), _item('b', msg: true)]),
        quota: const QuotaJour(3, 20),
        reponsesAuto: true,
      ),
    );
    expect(find.text('Ma Boutique'), findsWidgets);
    expect(find.text('Bot actif'), findsOneWidget);
    expect(find.text('3 / 20'), findsOneWidget);
    expect(find.text('Réponses auto'), findsOneWidget);
    expect(find.text('Nouveaux pagnes'), findsOneWidget);
    expect(find.textContaining('réaction'), findsWidgets);
    expect(find.text('avis à traiter'), findsOneWidget);
    expect(find.text('messages à traiter'), findsOneWidget);
    expect(find.text(kTexteHorsLigne), findsNothing);
  });

  testWidgets('réponses auto coupées et quota vide', (t) async {
    await _monte(
      t,
      HomeView(
        page: _active,
        pageChargee: true,
        posts: const LiteSnap<PostItem>([]),
        inbox: const LiteSnap<InboxItem>([]),
        reponsesAuto: false,
      ),
    );
    expect(find.text('Auto coupées'), findsOneWidget);
    expect(find.text("Aucune aujourd'hui"), findsOneWidget);
  });

  testWidgets('fil vide : message d\'attente du bot', (t) async {
    await _monte(
      t,
      HomeView(
        page: _active,
        pageChargee: true,
        posts: const LiteSnap<PostItem>([]),
        inbox: const LiteSnap<InboxItem>([]),
      ),
    );
    expect(find.text('Rien encore sur la Page.'), findsOneWidget);
  });

  testWidgets('données non arrivées : tirets dans les chiffres', (t) async {
    await _monte(t, const HomeView(page: _active, pageChargee: true));
    expect(find.text('—'), findsNWidgets(3));
  });

  testWidgets('hors ligne : bandeau visible', (t) async {
    await _monte(
      t,
      HomeView(
        page: _active,
        pageChargee: true,
        posts: const LiteSnap<PostItem>([], horsLigne: true),
        inbox: const LiteSnap<InboxItem>([]),
      ),
    );
    expect(find.text(kTexteHorsLigne), findsOneWidget);
  });

  testWidgets('droits insuffisants : message affiché', (t) async {
    await _monte(
      t,
      const HomeView(
        page: _active,
        pageChargee: true,
        erreur: 'Droits insuffisants. Reconnectez-vous.',
      ),
    );
    expect(find.textContaining('Droits insuffisants'), findsOneWidget);
    expect(find.text('Certaines données sont indisponibles'), findsOneWidget);
  });

  testWidgets('Page en erreur de connexion : message du bot', (t) async {
    await _monte(
      t,
      const HomeView(
        page: LinkedPage('1234567', 'Ma Boutique', PageEtat.erreur, 'Jeton refusé'),
        pageChargee: true,
      ),
    );
    expect(find.text('Erreur de connexion'), findsOneWidget);
    expect(find.text('Jeton refusé'), findsOneWidget);
    expect(find.text('Réponses IA du jour'), findsNothing);
  });

  testWidgets('raccourcis : Boîte, Publier, Mon bot', (t) async {
    var boite = 0, publier = 0, bot = 0;
    await _monte(
      t,
      HomeView(
        page: _active,
        pageChargee: true,
        posts: const LiteSnap<PostItem>([]),
        inbox: const LiteSnap<InboxItem>([]),
        onBoite: () => boite++,
        onPublier: () => publier++,
        onBot: () => bot++,
      ),
    );
    await t.tap(find.text('Boîte'));
    await t.pump();
    await t.tap(find.text('Quoi de neuf ?'));
    await t.pump();
    await t.tap(find.text('Mon bot'));
    await t.pump();
    expect((boite, publier, bot), (1, 1, 1));
  });
}
