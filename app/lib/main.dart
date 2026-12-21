import 'package:firebase_auth/firebase_auth.dart';
import 'package:firebase_core/firebase_core.dart';
import 'package:flutter/material.dart';

import 'login.dart';
import 'pages.dart';

const blue = Color(0xFF0A66FF);

Future<void> main() async {
  WidgetsFlutterBinding.ensureInitialized();
  var ready = true;
  try {
    await Firebase.initializeApp();
  } catch (_) {
    ready = false;
  }
  runApp(MyPageApp(ready: ready));
}

ThemeData theme(Brightness b) {
  final dark = b == Brightness.dark;
  return ThemeData(
    brightness: b,
    colorScheme: ColorScheme.fromSeed(seedColor: blue, brightness: b).copyWith(
      primary: blue,
      onPrimary: Colors.white,
      surface: dark ? const Color(0xFF0B1424) : const Color(0xFFF6F9FE),
    ),
    cardTheme: CardThemeData(
      elevation: 0,
      color: dark ? const Color(0xFF131F33) : Colors.white,
      shape: RoundedRectangleBorder(
        borderRadius: BorderRadius.circular(20),
        side: BorderSide(color: dark ? const Color(0xFF223047) : const Color(0xFFE4EBF5)),
      ),
    ),
    filledButtonTheme: FilledButtonThemeData(
      style: FilledButton.styleFrom(
        minimumSize: const Size.fromHeight(50),
        shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(16)),
      ),
    ),
  );
}

class MyPageApp extends StatelessWidget {
  const MyPageApp({super.key, required this.ready});
  final bool ready;

  @override
  Widget build(BuildContext context) {
    return MaterialApp(
      title: 'My Page',
      debugShowCheckedModeBanner: false,
      theme: theme(Brightness.light),
      darkTheme: theme(Brightness.dark),
      home: !ready
          ? const LoginScreen(ready: false)
          : StreamBuilder<User?>(
              stream: FirebaseAuth.instance.authStateChanges(),
              builder: (context, snap) {
                if (snap.connectionState == ConnectionState.waiting) {
                  return const Scaffold(body: Center(child: CircularProgressIndicator()));
                }
                return snap.data == null ? const LoginScreen(ready: true) : const PagesScreen();
              },
            ),
    );
  }
}
