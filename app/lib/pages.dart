import 'package:firebase_auth/firebase_auth.dart';
import 'package:flutter/material.dart';
import 'package:url_launcher/url_launcher.dart';

import 'api.dart';

class PagesScreen extends StatefulWidget {
  const PagesScreen({super.key});

  @override
  State<PagesScreen> createState() => _PagesScreenState();
}

class _PagesScreenState extends State<PagesScreen> {
  List<dynamic>? pages;
  String? error;

  @override
  void initState() {
    super.initState();
    load();
  }

  Future<void> load() async {
    try {
      final data = await apiGet('/pages');
      pages = data['pages'] as List<dynamic>;
      error = null;
    } catch (_) {
      error = 'Impossible de charger tes Pages. Tire vers le bas pour réessayer.';
    }
    if (mounted) setState(() {});
  }

  Future<void> connect() async {
    try {
      final data = await apiGet('/pages/connect');
      await launchUrl(Uri.parse(data['url'] as String), mode: LaunchMode.externalApplication);
    } catch (_) {
      if (!mounted) return;
      ScaffoldMessenger.of(context).showSnackBar(
          const SnackBar(content: Text('Connexion à Facebook impossible. Réessaie.')));
    }
  }

  @override
  Widget build(BuildContext context) {
    final list = pages;
    return Scaffold(
      appBar: AppBar(
        title: const Text('Mes Pages', style: TextStyle(fontWeight: FontWeight.w800)),
        actions: [
          IconButton(
            tooltip: 'Se déconnecter',
            icon: const Icon(Icons.logout),
            onPressed: () => FirebaseAuth.instance.signOut(),
          ),
        ],
      ),
      body: RefreshIndicator(
        onRefresh: load,
        child: ListView(
          physics: const AlwaysScrollableScrollPhysics(),
          padding: const EdgeInsets.all(16),
          children: [
            if (error != null) Text(error!),
            if (list == null && error == null) const Center(child: CircularProgressIndicator()),
            if (list != null && list.isEmpty) const Text('Aucune Page connectée pour le moment.'),
            for (final p in list ?? [])
              Card(
                child: ListTile(
                  leading: const Icon(Icons.flag_outlined),
                  title: Text(p['name'] as String),
                  subtitle: Text(p['bot_enabled'] == 1 ? 'Bot activé' : 'Bot en pause'),
                ),
              ),
            const SizedBox(height: 16),
            FilledButton(onPressed: connect, child: const Text('Connecter une Page')),
          ],
        ),
      ),
    );
  }
}
