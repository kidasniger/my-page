import 'package:firebase_auth/firebase_auth.dart';
import 'package:flutter/material.dart';

class LoginScreen extends StatefulWidget {
  const LoginScreen({super.key, required this.ready});
  final bool ready;

  @override
  State<LoginScreen> createState() => _LoginScreenState();
}

class _LoginScreenState extends State<LoginScreen> {
  bool busy = false;
  String? error;

  Future<void> signIn() async {
    setState(() {
      busy = true;
      error = null;
    });
    try {
      await FirebaseAuth.instance.signInWithProvider(GoogleAuthProvider());
    } on FirebaseAuthException catch (e) {
      error = 'Connexion impossible (${e.code}). Réessaie.';
    }
    if (mounted) setState(() => busy = false);
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      body: SafeArea(
        child: Padding(
          padding: const EdgeInsets.all(24),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: [
              const Spacer(),
              Center(
                child: ClipRRect(
                  borderRadius: BorderRadius.circular(28),
                  child: Image.asset('assets/icon.png', width: 120, height: 120),
                ),
              ),
              const SizedBox(height: 20),
              const Text('My Page',
                  textAlign: TextAlign.center,
                  style: TextStyle(fontSize: 30, fontWeight: FontWeight.w800)),
              const SizedBox(height: 8),
              const Text('Connecte-toi pour gérer ta Page.', textAlign: TextAlign.center),
              const Spacer(),
              if (!widget.ready)
                const Text('La connexion n\'est pas encore configurée dans cette version.',
                    textAlign: TextAlign.center),
              if (error != null) Text(error!, textAlign: TextAlign.center),
              const SizedBox(height: 12),
              FilledButton(
                onPressed: widget.ready && !busy ? signIn : null,
                child: Text(busy ? 'Connexion...' : 'Continuer avec Google'),
              ),
            ],
          ),
        ),
      ),
    );
  }
}
