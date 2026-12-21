import 'dart:convert';

import 'package:firebase_auth/firebase_auth.dart';
import 'package:http/http.dart' as http;

const base = 'https://my-page-worker.aboubacarsidikmoussagarba8720.workers.dev';

Future<Map<String, dynamic>> apiGet(String path) async {
  final token = await FirebaseAuth.instance.currentUser!.getIdToken();
  final res = await http.get(Uri.parse('$base$path'),
      headers: {'Authorization': 'Bearer $token'}).timeout(const Duration(seconds: 20));
  if (res.statusCode != 200) throw Exception('erreur ${res.statusCode}');
  return jsonDecode(utf8.decode(res.bodyBytes)) as Map<String, dynamic>;
}
