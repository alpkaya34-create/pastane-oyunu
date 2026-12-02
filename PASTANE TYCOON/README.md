# Pastane İmparatorluğu

`pastane.html` dosyasını tarayıcıda açarak oynayabilirsin. `css`, `js` ve `vendor` klasörlerini HTML dosyasının yanında tut. WebGL destekleyen bir tarayıcı gerekir. Misafir oyunu için hesap veya internet gerekmez; hesaba giriş ve bulut kaydı internet ister. VS Code Live Server ile de açılabilir (projedeki port: 5502).

## Bu sürümde yapılanlar

- Hesap oluşturma, sıfır bakiyeli kayıt yükleme ve bulut yüklenmeden otomatik kayıt yapılması düzeltildi.
- Yerel kayıt tek bir snapshot olarak, misafir ve her kullanıcı için ayrı tutulur. Eski `bt_*` kayıtları silinmeden misafir oyununa aktarılır. Bulut okunamazsa boş oyun buluta yazılmaz.
- Finans raporu gerçek gelir ve giderleri saklar. Yükseltme fiyatlarının fazladan üç kat büyümesi, tekrar alınabilen istasyonlar ve yanlış gelir etiketleri düzeltildi.
- Yağmur seçimi, hava durumu nesnesinin yanlışlıkla değiştirilmesi, kombo çarpanının azalması, trafik hareketi, gizli balon tıklamaları ve ileri aşamaların bina etkileşimleri düzeltildi.
- Paylaşılan parçacık geometrilerinin erken silinmesi ve dünya değişimlerinde grafik kaynaklarının birikmesi giderildi. Arka planda üretim ve sahne güncellemeleri durur.
- Yedi kalıcı görev, tek seferlik ödüller, üretim göstergesi, oynanış rehberi ve klavye kısayolları eklendi.
- Hesaplı oyuncular için Firebase Realtime Database üzerinden arkadaş kodu, arkadaş listesi, görev daveti/kabulü ve canlı takım ilerlemesi eklendi. Görev panosu her 6 saatte yenilenir; her panoda 1, 3 ve 7 günlük, iki veya üç ayrı oyun hedefi içeren görevler bulunur. Otuz tematik görev kalıbı haftalık rotasyonda tekrar etmeden sunulur; hedefler ve zorluk oyuncu tarafından düzenlenemez. Takımın her hedefteki ilerlemesi ayrı canlı çubuklarla izlenir; süre/zorluğa bağlı para, başarı ve aroma kuponu kazanılır. Aroma dokunuşu sayacı da yerel/bulut kaydında saklanır. Misafir oyununda menü görünür; çevrimiçi görevler için hesaba giriş gerekir.
- Kapalıyken temel pasif üretimin %50’si birikir. Normal sınır 4 saat, mevcut çelik kasa lisansı için 24 saattir. Dönüşte bakiyeye eklenir ve tekrar verilmemesi için kaydedilir. Geçici hava/kombo/izdiham bonusları ve kurye geliri bu hesaba katılmaz.
- Three.js r128 ve GSAP 3.12.2 projeye alındı; misafir oynanışı bu dosyaları CDN’den indirmeyi gerektirmez. Özgün lisans başlıkları dosyalarda korunur.

## Kontroller

Aroma butonuyla müşteri çek; şimşek menüsünden üretimi geliştir. Para göstergesi finansı, ürün göstergesi aşamaları açar. Pastaneye dokunarak içeri gir, “Sokağa dön” ile geri çık. “Görevler” ile ödülleri topla, `?` ile rehberi aç.

Klavye: **Boşluk** aroma, **U** geliştirmeler, **G** görevler, **Esc** açık pencereyi kapatır. Yazı alanlarında bu kısayollar çalışmaz.

## Ödeme ve bulut sınırları

Eski kod, ürün bilgisi okuma veya tarayıcı onay kutusu sonrasında ödeme yapılmış gibi lisans açıyordu. Bu akış kaldırıldı; mağaza artık “Yakında” durumundadır. Gerçek satış açılmadan önce platform ödeme akışı, sunucuda satın alma doğrulaması ve abonelik süresi/iptali uygulanmalıdır. Mevcut kayıtlı ayrıcalıklar korunur.

Firebase hesabı ve veritabanı yapılandırması korunmuştur. Otomatik testler Firebase’i taklit eder; gerçek hesaplara veya veritabanına yazmaz. Arkadaş ağı `friendCodes`, `socialProfiles`, `friendships`, `coopInvites`, `coopRooms` ve `coopPlayers` yollarını kullanır. Çevrimiçi özelliği açmadan önce Realtime Database kurallarında yalnızca giriş yapmış kullanıcıların kod/profil araması yapabildiğini; profil ve arkadaş listesi yazmalarının hesap sahibine, davetlerin alıcıya/gönderene, oda ve ilerleme yazmalarının ise yalnızca oda katılımcılarına sınırlandığını doğrula. Gerekli izinler yoksa arayüz Firebase erişim hatasını gösterir; genel veritabanı okuma/yazma izni verme. Görev ilerlemesi tarayıcıdan bildirildiği için ödüller güvenilir rekabetçi ekonomi sayılmaz; üretimde ödül ve ilerleme doğrulaması sunucu/Cloud Functions tarafında yapılmalıdır.

Tarayıcı verilerini temizlemek misafir kaydını siler. Eski dosyadan geçişte kayıt için aynı tarayıcı ve aynı adres/portu kullan; tarayıcılar kayıtları adres bazında ayırır.

## Geliştirici testi

Node.js, Playwright ve Chrome kurulu bir ortamda:

```powershell
node tests/smoke.cjs
```

Playwright farklı yerdeyse `PLAYWRIGHT_MODULE`, tarayıcı farklı yerdeyse `BROWSER_PATH` ortam değişkenini tam dosya yolu ile belirt. Testler geçici bir localhost sunucusu ve ayrı tarayıcı profilleri kullanır. Ekran görüntüleri `tests/artifacts` altına kaydedilir.
