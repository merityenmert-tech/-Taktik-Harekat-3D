# Taktik Harekât 3D

Telefonda çevrimdışı oynanan 3B taktik aksiyon (Call of Duty benzeri, omuz üstü kamera).

- 5 görev: Karakol Savunması, Vadi Baskını, Rehine Kurtarma, Şehir Operasyonu, Kale Kuşatması (5 ayrı harita: çöl, orman, kar, gece şehri, kale)
- 6 operatör (Efsane Diyarları'ndaki sınıf mantığı): Komutan, Ağır Silah, Keşif, Nişancı, Sıhhiye, Hücum — kendi perk'leri var
- Silah yükseltme +1…+10; +7 turuncu, +8 kırmızı, +9 mavi, +10 mor alevli parlama
- Seri ödülleri: İHA (radar), hava saldırısı; düşen kutular; radar + pusula; operatör değiştirme
- Düşman: Kızıl Lejyon (er, akıncı, zırhlı, keskin, bombacı, komutanlar)

## APK
GitHub Actions `.github/workflows/apk.yml`. Depo sırlarına `KEYSTORE_BASE64` ve `KEYSTORE_PASSWORD` ekleyin
(Efsane Diyarları ile aynı anahtarı kullanabilirsiniz). Her sürüm aynı anahtarla imzalanır, sürüm numarası
çalıştırma sayısından gelir; yeni sürüm eskisinin üzerine kurulur.

Güncellemelerde kayıt bozulmasın: `applicationId` (com.merityenmert.taktikharekat), imza anahtarı ve
`taktik-v2` kayıt anahtarı değiştirilmemeli; yeni kayıt alanları `public/data.js` içindeki `migrate` işlevine eklenmeli.

Bilgisayarda deneme: `cd public && python3 -m http.server 8000`

Three.js r169 (MIT). Karakterler: KayKit Adventurers ve Skeletons, Kay Lousberg (CC0). Sesler sentezlenir.

## v2.2
- Nişangâh/kamera düzeltildi (karakter nişangâhın solunda, kafa hizasında değil); **Oto Nişan** (OTO NİŞAN düğmesi / T tuşu, ayar kaydedilir)
- Dalga sonu ödülü artık ihtiyaca göre (can/cephane/karakol/kayıp) sıralanır; kazanılan kredi her dalga sonunda kayda işlenir
- Savaş alanı ~1.5-2x büyüdü, ek düşman kampları ve ikmal kutuları, daha yoğun dekor
- Telefon HUD çakışmaları giderildi
