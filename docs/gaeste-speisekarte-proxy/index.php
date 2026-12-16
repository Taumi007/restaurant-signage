<?php
// Gäste-Speisekarte (Restaurant Signage) – Proxy für die Restaurant-Website.
//
// Gäste rufen z. B. https://www.mein-restaurant.at/speisekarte/ auf. Dieses Skript holt die Seite, die Daten
// und die Fotos serverseitig von Home Assistant – die Home-Assistant-Adresse und der Schlüssel stehen nur hier
// und erscheinen nie im Browser der Gäste.
//
// Einrichtung: Ordner "speisekarte" auf dem Webspace anlegen, diese Datei und .htaccess hineinkopieren und
// unten die geheime Adresse aus Home Assistant eintragen (Signage → Einstellungen → Gäste-Speisekarte).
// Ist Home Assistant kurz nicht erreichbar, liefert das Skript den zuletzt geladenen Stand aus (Ordner "cache").

$UPSTREAM = 'https://HIER-DIE-HA-ADRESSE/signage-menu/HIER-DER-SCHLUESSEL/'; // mit / am Ende

$p = isset($_GET['p']) ? $_GET['p'] : '';
if (!preg_match('#^(|menu\.json|img/[A-Za-z0-9._-]{1,120})$#', $p)) { http_response_code(404); exit; }

$cacheDir = __DIR__ . '/cache';
$cacheFile = $cacheDir . '/' . ($p === '' ? 'index.html' : str_replace('/', '_', $p));
$isImg = strpos($p, 'img/') === 0;

$headers = [];
$ch = curl_init($UPSTREAM . $p);
curl_setopt_array($ch, [
    CURLOPT_RETURNTRANSFER => true,
    CURLOPT_FOLLOWLOCATION => false,
    CURLOPT_CONNECTTIMEOUT => 5,
    CURLOPT_TIMEOUT => 15,
    CURLOPT_HTTPHEADER => ['Accept-Encoding: identity'],
    CURLOPT_HEADERFUNCTION => function ($c, $line) use (&$headers) {
        $parts = explode(':', $line, 2);
        if (count($parts) === 2) $headers[strtolower(trim($parts[0]))] = trim($parts[1]);
        return strlen($line);
    },
]);
$body = curl_exec($ch);
$status = (int) curl_getinfo($ch, CURLINFO_RESPONSE_CODE);
curl_close($ch);

$types = ['' => 'text/html; charset=utf-8', 'menu.json' => 'application/json; charset=utf-8'];
header('X-Robots-Tag: noindex, nofollow');
header('Referrer-Policy: no-referrer');

if ($body !== false && $status === 200) {
    if (!$isImg) { @mkdir($cacheDir, 0750, true); @file_put_contents($cacheFile, $body); }
    header('Content-Type: ' . (isset($headers['content-type']) ? $headers['content-type'] : ($types[$p] ?? 'application/octet-stream')));
    header('Cache-Control: ' . (isset($headers['cache-control']) ? $headers['cache-control'] : 'no-cache'));
    echo $body;
    exit;
}
// Home Assistant nicht erreichbar: letzten Stand ausliefern
if (!$isImg && is_file($cacheFile)) {
    header('Content-Type: ' . $types[$p]);
    header('Cache-Control: no-cache');
    readfile($cacheFile);
    exit;
}
http_response_code($status === 404 ? 404 : 503);
echo $status === 404 ? 'Nicht gefunden' : 'Die Speisekarte ist gerade nicht erreichbar.';
