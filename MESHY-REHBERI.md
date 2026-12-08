# Meshy ile özel karakter ve çevre ekleme

Meshy API anahtarı ücretli plan ister. Anahtarı kimseyle paylaşmayın; yalnızca kendi bilgisayarınızdaki komuta yazın:

    npx add-mcp @meshy-ai/meshy-mcp-server --name meshy -g --env MESHY_API_KEY=msy_ANAHTARINIZ

Meshy modelleri 3 gün saklar; üretince hemen indirin (GLB).

## Oyuna ekleme
1. GLB dosyalarını `public/models/custom/` klasörüne koyun.
2. `manifest.example.json` dosyasını `manifest.json` olarak kopyalayıp yalnızca eklediklerinizi bırakın.
3. GitHub'a yükleyin; APK iş akışı kendiliğinden derler. Manifest yoksa oyun KayKit karakterleriyle çalışır.

Anahtarlar: operators (demir, kaya, sezer, aydin, elif, bora), enemies (rifle, rusher, heavy, marksman, grenadier, boss),
hostage (main), props (house, building, tower, tent, container, truck, car, wall, crate, barrel, rock, pillar).
Karakter modeli yan dönük çıkarsa `rotY` (radyan, örn. 3.1416) verin. Çevre modelleri engelin boyutuna sığdırılır.

## Telefon için ayarlar
- Düşük poligon (low-poly): karakter 5-10 bin üçgen, ev 3-8 bin; doku 1024 px.
- Karakter için Meshy'de "rig" (insansı) + hazır "idle / walk / run / death" animasyonları alın. Animasyon adları
  idle, walk, run, death içermeli (oyun adlarına göre eşleştirir).
- Özel karakterde silah modele dahil olmalı (oyun ayrıca silah takmaz). Karakter ayakta, T pozunda üretilsin.

## Hazır istemler (text-to-3D)
Operatör: "low-poly stylized tactical soldier, olive green combat uniform, helmet, plate carrier vest, backpack, holding assault rifle, game character, T-pose"
Düşman: "low-poly stylized enemy soldier, dark red uniform, black helmet with glowing red eyes, armored vest, game character"
Zırhlı: "low-poly heavy armored enemy trooper, dark crimson armor, large shoulder plates, machine gun"
Komutan: "low-poly stylized warlord commander, black and gold armor, horned helmet, cape, menacing, game boss"
Sıhhiye: "low-poly stylized combat medic, white-green uniform, red cross backpack, helmet"
Rehine: "low-poly stylized civilian scientist, blue jacket, glasses, hands tied, game character"
Ev (kar): "low-poly snowy wooden village house, snow-covered roof, warm lit windows, game asset"
Bina (şehir): "low-poly modern city building, 6 floors, lit windows, concrete, game asset"
Kule (kale): "low-poly medieval stone castle tower with battlements and conical roof, game asset"
Çadır: "low-poly military canvas tent, olive green, game asset"
