# YerVar — Demo senaryosu ve sunum

PAÜ Hackathon 2026 · Kerem (konuşmacı) + Kaan (operatör)

Bu dosyada sırasıyla şunlar var: hazırlık kontrol listesi, adım adım canlı demo, 3 dakikalık sunum metni ve jürinin sorabileceği sorulara cevaplar.

**Roller**
- **Kerem (konuşmacı):** sahnede konuşur, jüriyi yönlendirir.
- **Kaan (operatör):** laptopu ve Ayşe'nin telefonunu kullanır.
- **Projektör:** laptop ekranı. Ekranı ikiye bölün: solda `staff.html` (görevli paneli), sağda dar bir tarayıcı penceresinde öğrenci uygulaması `/`, Ayşe olarak giriş yapılmış hâlde. Giriş yalnızca kullanıcı seçmek olduğu için Ayşe aynı anda hem laptopta hem telefonda açık kalabilir. Laptoptaki pencere herkesin görmesi için, telefon QR okutmak için.

---

## 1. Hazırlık kontrol listesi (sahneye çıkmadan önce)

### Sunucu
- [ ] `git pull`, ardından:
  ```powershell
  cd backend; npm install
  $env:SIMULATE_LOCATION="1"; npm start
  ```
  Telefonlar laptopa `http://` ile LAN IP üzerinden bağlanır. Tarayıcılar güvenli olmayan (http) sayfalara konum vermediği için kapı QR'ındaki konum kontrolünü `SIMULATE_LOCATION=1` atlatır. Bunun yerine `backend/.env` dosyasına `SIMULATE_LOCATION=1` satırı da yazılabilir.
- [ ] `http://localhost:3000/api/health` adresi `{ "ok": true, ... }` döndürüyor.
- [ ] `backend/.env` içinde `GEMINI_API_KEY=...` var. **Yoksa da demo çalışır**: AI kural tabanlı yedekle cevap verir, sadece "neden" metinleri daha kalıp gibi olur. Anahtar commit'lenmez.

### Ağ
- [ ] Laptopun LAN IP'sini bulun: `ipconfig` → kullandığınız Wi-Fi bağdaştırıcısının altındaki **IPv4 Adresi** (ör. `192.168.1.34`).
- [ ] Windows Güvenlik Duvarı'nda 3000 portunu açın (yönetici PowerShell):
  ```powershell
  New-NetFirewallRule -DisplayName "YerVar 3000" -Direction Inbound -Protocol TCP -LocalPort 3000 -Action Allow
  ```
  İlk `npm start`'ta Windows "Node.js'e izin ver" diye sorarsa **Özel ağlar** kutusunu işaretleyin. Wi-Fi profili "Ortak" ise "Özel"e çevirin.
- [ ] Ayşe'nin telefonu, jüri telefonu ve laptop **aynı Wi-Fi'da**. Telefondan `http://<LAN-IP>:3000/api/health` açılıyor.
- [ ] Hackathon Wi-Fi'ı cihazların birbirini görmesini engelliyorsa (istemci yalıtımı) yedek: laptoptan veya bir telefondan **mobil hotspot** açın, herkes ona bağlansın. IP değişir; QR'ları yeni IP ile tekrar üretin.

### QR'lar
- [ ] `http://localhost:3000/qr.html` sayfasını açın, üstteki **"Sunucu adresi"** alanına `http://<LAN-IP>:3000` yazın.
- [ ] Yazdırılacaklar: **Kapı**, **Çıkış** ve **tüm masa QR'ları** (A-1…A-15, B-1…B-15). Ayşe'nin rezerve edeceği masayı AI seçer ve önceden bilemeyiz, bu yüzden hepsini basın; 2–3 A4 tutar. Yazıcı yoksa QR'ları ikinci bir telefonda ya da tablette ekranda gösterin.
- [ ] Kapı QR'ını jüri masasına, Çıkış QR'ını ve masa QR'larını sahnedeki masaya koyun. Masa QR'larını koda göre sıralayın ki doğru masayı hemen bulun.
- [ ] Ayşe'nin telefonunda öğrenci uygulamasını, **kameranın QR linkini açtığı tarayıcıda** açıp Ayşe Yılmaz'ı seçin (iPhone'da Safari, Android'de genellikle Chrome). Kullanıcı seçimi tarayıcıya kaydedilir; QR başka bir tarayıcıda açılırsa yeniden kullanıcı seçmek gerekir.

### Ekranlar
- [ ] Projektörde solda `http://localhost:3000/staff.html`, sağda dar pencerede `http://localhost:3000/` (Ayşe).
- [ ] Laptopta şikâyet adımı için ayrı bir tarayıcı (Edge, Firefox ya da gizli pencere) hazır olsun. Böylece Ayşe penceresindeki oturum bozulmaz.
- [ ] Telefon parlaklığı yüksek, sessiz modda, bildirimler kapalı; laptop şarjda, ekran koruyucu kapalı.

### Temiz başlangıç (**sahneye çıkmadan hemen önce**, en fazla 1 dk önce)
- [ ] Görevli panelinde **"Sıfırla"**. Sayaç `0 masa-saat` göstermeli, doluluk ~%70 olmalı.
- [ ] Neden hemen önce? Simülasyon saati gerçek zamanla da ilerler. Elif'in (A-12) mola aşımı sıfırlamadan yaklaşık 5 dk sonra kendiliğinden masa boşaltmaya, B-10 rezervasyonu ~15 dk sonra yanmaya döner. Erken sıfırlarsanız bu anlar sahneden önce olur ve sahnede gösterilecek bir şey kalmaz.
- [ ] Sağ pencerede ve telefonda Ayşe seçili; görünüm anahtarı **Klasik görünüm**de.

---

## 2. Adım adım canlı demo (~5–6 dk)

Demodaki karakterler:
- **Ayşe Yılmaz (u1):** skor 100, kütüphanede değil. Demonun kahramanı.
- **Misafir Jüri (u8):** jüri kendi telefonundan bununla rezervasyon yapar.
- **Burak Arslan (u5):** A-8'de oturuyor ve gürültü yapıyor.
- **Mehmet (u2, A-7), Zeynep (u3, A-9), Can (u4, A-3):** Burak'ın yakınında oturuyorlar, şikâyet edenler bunlar.
- **Elif Şahin (u6):** A-12. Yemek molasını aşmış, masası eşyalı ama boş.
- **Selin Aydın (u7):** B-4. "Hâlâ burada mısın?" sorusuna cevap vermediği için masası şüpheli.

Demoda 60 dakikalık yemek molası yerine **15 dakikalık ihtiyaç molası** kullanılır, çünkü yemek molası sahnede beklemek için fazla uzun.

> **Zaman notu:** "Zamanı hızlandır" tüm sistemi birlikte ileri alır. Adım 9'daki "+10 dk ×2" sırasında Elif'in masası ve B-10 rezervasyonu da kendiliğinden boşalabilir; jüri rezervasyonunu kapıda okutmadıysa o da yanar. Bunlar hata değil, ürünün kendisi. O an sayacı gösterin: "Siz Ayşe'yi izlerken sistem arka planda iki masayı kendisi geri kazandı."

### Adım 1 — "Yer yok" algısı (Klasik görünüm)
- **Kim/nerede:** Projektör, iki pencerede de **Klasik görünüm**.
- **Ekranda:** Neredeyse her masa kırmızı, birkaç yeşil var.
- **Kerem:** "Sınav haftasında kütüphaneye bakan bir öğrenci bunu görür: her yer dolu."
- **Ters giderse:** Anahtar görünmüyorsa doğrudan YerVar görünümünde başlayın ve "kırmızı + sarı = klasik gözle dolu" diye anlatın.

### Adım 2 — YerVar görünümüne geç
- **Kim/nerede:** Kaan, görevli panelinde ve Ayşe penceresinde anahtarı **YerVar görünümü**ne alır.
- **Ekranda:** Kırmızıların bir kısmı **sarı 🎒** olur (eşyalı boş); A-12 (Elif) sarı görünür, B-4 (Selin) mor yanıp söner. Anahtarın altında "Klasikte X masa dolu görünüyor, aslında Y tanesi eşyalı boş." yazar.
- **Kerem:** "Aynı kütüphane, aynı an. Bu sarı masalarda çanta var ama insan yok."
- **Ters giderse:** Sarı masa yoksa sıfırlama çok erken yapılmıştır; "Sıfırla"ya basın ve tekrar bakın.

### Adım 3 — Ayşe AI'a soruyor
- **Kim/nerede:** Ayşe penceresi (laptop, sağda) → Harita sekmesi → **"✨ Yapay zekâya sor"** kutusu. Kişi sayısı 1, metin: `sabah, güneş almayan, prizli` → **"Öner"**.
- **Ekranda:** En fazla 3 öneri (masa kodu, puan, "neden" cümlesi). Önerilen masalar haritada turkuaz halkayla parlar.
- **Kerem:** "Ayşe cümleyle soruyor. Yapay zekâ bunu filtreye çeviriyor, masayı ise algoritmamız seçiyor: güneşi saate ve cepheye göre hesaplıyor."
- **Ters giderse:** Gemini yanıt vermezse yaklaşık 5 sn sonra kural tabanlı yedek cevap verir; öneriler yine gelir. Hiç öneri gelmezse haritadan prizli (⚡) boş bir masa seçip devam edin.

### Adım 4 — Rezervasyon
- **Kim/nerede:** Ayşe, ilk önerideki **"Bunu rezerve et"** (ya da masaya dokunup bilet panelindeki "Rezerve et").
- **Ekranda:** AI'ın önerdiği masa (ör. A-x) görevli panelinde **maviye** döner. Oturumum sekmesinde bilet kartı ve kapı QR geri sayımı (20:00) görünür.
- **Kerem:** "Sinema bileti alır gibi. Artık 20 dakikası var; gelmezse masa yanar ve başkasına açılır."
- **Ters giderse:** 409 (masa dolu) çıkarsa ikinci öneriyi rezerve edin.

### Adım 5 — Kapı QR'ı (konum doğrulama)
- **Kim/nerede:** Kaan, Ayşe'nin telefonuyla **Kapı** QR'ını okutur.
- **Ekranda:** "Kapı girişi" → "Konumun doğrulanıyor…" → yeşil ✓. Telefonda geri sayım masa QR'ına (10 dk) geçer.
- **Kerem:** "Kapıdaki QR, telefon kütüphaneye 100 metreden yakınsa geçerli. Yani QR'ın fotoğrafını arkadaşına atıp evden yer tutamazsın." (Demoda konum simüle ediliyor; bunu sorulursa söyleyin.)
- **Ters giderse:** QR okunmazsa telefonda `http://<LAN-IP>:3000/scan.html?type=entrance` adresini elle açın. Kullanıcı seçimi çıkarsa Ayşe'yi seçin.

### Adım 6 — Masa QR'ı
- **Kim/nerede:** Ayşe'nin telefonu, rezerve edilen masanın QR'ı (ör. A-x).
- **Ekranda:** "Masa A-x" → ✓. Masa panelde **kırmızıya** (dolu) döner. Oturumum'da oturum bitişine kalan süre ve mola butonları görünür.
- **Kerem:** "Ayşe oturdu. 20 dakikada kat kat dolaşmak yerine 1 dakikada masasında."
- **Ters giderse:** `http://<LAN-IP>:3000/scan.html?type=table&id=A-x` adresini elle açın.

### Adım 7 — Jüri canlı rezervasyon yapıyor (en etkili an)
- **Kim/nerede:** Kerem Kapı QR kâğıdını jüriye uzatır: "Telefonunuzun kamerasıyla okutun."
- **Jüri için kısa akış:**
  1. Kamerayla **Kapı QR'ını** okut → açılan linke dokun.
  2. Kullanıcı seçiminde **"Misafir Jüri"**yi seç.
  3. Uygulamaya geç → **Harita** → yeşil (boş) bir masaya dokun.
  4. **"Rezerve et"**.
- **Ekranda (projektör):** Jürinin seçtiği masa görevli panelinde **anında maviye** döner.
- **Kerem:** "Şu an projektörde gördüğünüz mavi masa, sizin telefonunuzdan geldi."
- **Ters giderse:** Kapı QR'ı jüriyi rezervasyonsuz giriş ekranına götürüyorsa (önerilen boş masalar listesi), jüri oradan bir masa seçsin ya da sahnedeki o masanın QR'ını okutup otursun; masa mavi yerine kırmızı olur, mesaj aynıdır. Telefon bağlanamıyorsa jüri adres çubuğuna `http://<LAN-IP>:3000` yazsın (adresi slaytta büyük yazın). Hiçbiri olmazsa Kaan laptoptaki ikinci tarayıcıda Misafir Jüri ile rezerve etsin.
- **Not:** Jüri sonrasında kapı QR'ını okutmazsa rezervasyonu adım 9'daki zaman hızlandırmasında yanar. Bunu esprili bir kanıt olarak kullanın: "Sistem jüriyi bile kayırmıyor, gelmeyen rezervasyon yanıyor ve masa geri kazanılıyor."

### Adım 8 — Ayşe ihtiyaç molasına çıkıyor
- **Kim/nerede:** Ayşe'nin telefonu, **Çıkış** QR'ı → "İhtiyaç molası". Yedek: Oturumum sekmesindeki "İhtiyaç molası (15 dk)" butonu.
- **Ekranda:** Masa **turuncu** (molada); telefonda 15:00 mola geri sayımı.
- **Kerem:** "Mola hakkı var: yemek için 60, ihtiyaç için 15 dakika. Ama çantasını bırakıp saatlerce kaybolamaz."
- **Ters giderse:** `scan.html?type=exit` adresini elle açın ya da butonu kullanın.

### Adım 9 — Zamanı hızlandır: mola aşımı
- **Kim/nerede:** Kaan, görevli panelinde **"+10 dk"** butonuna **iki kez** basar.
- **Ekranda:** 
  - İlk basışta (5 dk kala) telefona mola hatırlatması düşer.
  - İkinci basıştan sonra mola 5 dk aşılmıştır: Ayşe'ye **mola aşımı uyarısı** gelir, güven skoru düşer (ör. 100 → 95), Oturumum'da kırmızı uyarı ve **"Molayı uzat (−3 puan)"** görünür.
  - Aynı sırada Elif'in A-12'si ve B-10 rezervasyonu (jürinin rezervasyonu da olabilir) otomatik boşalır. Panelin üstündeki **"Bugün işgalden kurtarılan: X masa-saat"** sayacı artmaya başlar.
- **Kerem:** "Yirmi dakika geçti. Ayşe molayı aştı ve sistem onu uyardı. Bu arada, Elif bir saattir yemekte; sistem onun masasını kendisi boşalttı. Sayaca bakın."
- **Ters giderse:** Uyarı gelmezse bir kez daha "+10 dk"ya basmayın, çünkü mola bitişinden 10 dk sonra Ayşe'nin masası boşalır. Önce Bildirimler sekmesine bakın, birkaç saniye (5 sn'lik kontrol döngüsü) bekleyin.

### Adım 10 — Molayı uzat ve dön
- **Kim/nerede:** Ayşe, **"Molayı uzat (−3)"** → ardından masasının QR'ını okutur (moladan dönüş).
- **Ekranda:** Skor bir kez daha düşer (ör. 95 → 92). Masa tekrar kırmızı (dolu), oturum devam eder.
- **Kerem:** "Kural ceza için değil, adalet için: geç kalabilirsin ama bunun bir bedeli var. Skor düşerse rezervasyon hakkın daralıyor."
- **Ters giderse:** Uzatma butonu yoksa doğrudan masa QR'ıyla dönün. Masa çoktan boşaldıysa bunu da gösterin: "10 dakika daha gecikseydi masası sıradakine geçecekti; şimdi geçti."

### Adım 11 — Gürültü şikâyeti (3 kişi)
- **Kim/nerede:** Laptopta ikinci tarayıcı (ya da sağ pencerede giriş ekranına dönüp kullanıcı değiştirerek). Her kullanıcı için: kullanıcıyı seç → **Şikâyet** sekmesi → masa **A-8** → metin → "Gönder".
  1. **Mehmet Kaya** (A-7): `Yan masa sürekli yüksek sesle konuşuyor`
  2. **Zeynep Demir** (A-9): `Telefonla konuşuyor, çok rahatsız edici`
  3. **Can Öztürk** (A-3): `A-8'den gelen ses yüzünden odaklanamıyorum`
- **Ekranda:**
  - Her gönderimde **AI analizi kartı** çıkar: kategori (🔊 ses / 📱 telefon), ciddiyet noktaları, kısa özet, "Şikâyetin anonimdir" notu.
  - **2. şikâyetten** sonra Burak'a gürültü uyarısı gider (skoru −10).
  - **3. şikâyetten** sonra görevli panelinin bildirim akışına **"A-8 kontrole git"** düşer, AI özetiyle birlikte.
- **Kerem:** "Şikâyet sadece yakında oturanlardan, anonim. İki kişi şikâyet edince sistem önce kişiyi uyarıyor, üç kişi olunca görevliyi çağırıyor. Görevli 30 masayı dolaşmıyor, nereye gideceğini biliyor."
- **Ters giderse:** Gemini yoksa kategori anahtar kelimeyle belirlenir, kart yine gelir. "Şikâyet edemezsin" hatası çıkarsa (mesafe ya da check-in kuralı) başka bir yakın kullanıcıyla deneyin. Kullanıcı değiştirince Ayşe penceresine geri dönmeyi unutmayın.

### Adım 12 — Görevli aksiyonu
- **Kim/nerede:** Görevli paneli, "A-8 kontrole git" kartı → **"Kontrol edildi"**.
- **Ekranda:** Kart soluklaşır, "Aktif uyarı" sayısı azalır.
- **Kerem:** "Görevli gitti, uyardı, tek tıkla kapattı. Şikâyet asılsız çıksaydı 'Asılsız' der ve şikâyet eden puan kaybederdi."
- **Alternatif:** Selin'in B-4 "şüpheli" bildiriminde **"Masayı boşalt"** deyin; masa yeşile döner, sayaç artar.

### Adım 13 — Final: "+30 dk" ve sayaç
- **Kim/nerede:** Görevli panelinde **"+30"** çipi.
- **Ekranda:** Süresi dolan eşyalı-boş masalar otomatik boşalır (sarılar yeşile döner). Elif'in A-12'si ve B-10 adım 9'da boşalmadıysa şimdi boşalır. **"Bugün işgalden kurtarılan: X masa-saat"** sayacı artar; altta "Yanan rezervasyon · Otomatik boşaltma" sayıları da yükselir.
- **Kerem:** "Bu sayı YerVar'ın asıl ürünü: çantaların işgal ettiği ve öğrencilere geri verilen masa-saat. Bu, beş dakikalık bir demoda oldu; şimdi bunu 400 masalık bir kütüphanede bütün bir sınav haftası için düşünün."
- **Ters giderse:** Sayaç artmazsa Selin'in B-4 bildiriminde "Masayı boşalt" deyin. Görevli boşaltması da sayaca eklenir.

### Kısa demo (süre 2 dakikaya düşerse)
Adım 2 (Klasik → YerVar) → 3 (AI) → 4 (rezerve) → 7 (jüri) → 9 (+10 ×2, sayaç) → 13 (+30, sayaç). QR adımlarını tek cümleyle anlatın.

### Demo sonrası
Yeni bir prova ya da tekrar için görevli panelinde **"Sıfırla"**. Sunucuyu yeniden başlatmak da örnek veriye döndürür.

---

## 3. Sunum metni (3 dakika)

Yavaş ve net okuyun. Köşeli parantezler sahne notudur, okunmaz.

**[0:00–0:10] Açılış**

> Kütüphanede yer yok değil; yer var ama boş duruyor. YerVar, çantaların tuttuğu masaları öğrencilere geri veriyor.

**[0:10–0:40] Problem: Ayşe'nin sabahı**

> Sınav haftası. Ayşe sabah dokuzda PAÜ kütüphanesine geliyor. Birinci kat dolu, ikinci kat dolu. Yirmi dakika kat kat dolaşıyor. Bir şey dikkatini çekiyor: masaların üçte birinde çanta var, kitap var, ama kimse yok. Ayşe o gün merdivende, dizinin üstünde çalışıyor. Dolaşırken de gerçekten çalışanların dikkatini dağıtıyor. Yani sorun yer azlığı değil; sorun, boş masanın dolu görünmesi.

**[0:40–1:25] Çözüm: nasıl çalışıyor**

> YerVar'da Ayşe telefonundan canlı kat planını açıyor. [Klasik → YerVar anahtarını göster.] Klasik gözle her yer kırmızı. YerVar görünümünde sarılar çıkıyor: eşyalı ama boş masalar.
> Ayşe sinema koltuğu seçer gibi masasını rezerve ediyor. Yirmi dakika içinde kapıdaki QR'ı okutmalı; telefon kütüphaneye yüz metreden uzaksa giriş geçmiyor, yani QR'ın fotoğrafıyla evden yer tutulamıyor. Sonra masadaki QR'la oturuyor.
> Mola serbest ama süreli: yemek altmış, ihtiyaç on beş dakika. Süre dolunca uyarı geliyor; dönmezse masa kendiliğinden boşalıyor. Gelmeyen, molayı aşan, gürültü yapan güven skoru kaybediyor ve rezervasyon hakkı daralıyor. Görevli de tek ekrandan şüpheli masaları ve şikâyetleri görüyor.

**[1:25–2:05] Yapay zekâ**

> Yapay zekâyı iki somut iş için kullanıyoruz.
> Birincisi masa önerisi. Ayşe "sabah, güneş almayan, prizli" yazıyor. Dil modeli bu cümleyi filtreye çeviriyor. Masayı model seçmiyor: algoritmamız güneşi saate ve cepheye göre hesaplıyor, boş masaları puanlıyor, arkadaş grupları için yan yana masaları buluyor. Model sadece "neden bu masa" cümlesini yazıyor.
> İkincisi şikâyetler. Serbest metni ses, telefon ya da hareket diye sınıflandırıyor, ciddiyetini belirliyor ve görevliye tek cümlelik özet gönderiyor. Şikâyet eden anonim.
> Model yanıt vermezse kural tabanlı yedek devreye giriyor; sistem yapay zekâ yüzünden asla durmuyor.

**[2:05–2:50] Değer: masa-saat hesabı**

> Kazancı varsayımlarımızı açıkça söyleyerek hesaplayalım.
> Varsayım bir: kütüphanede dört yüz çalışma masası var. Varsayım iki: sınav haftasında bunların yüzde otuzu, yani yüz yirmi masa, günde ortalama üç saat eşyalı boş duruyor. Bu, günde üç yüz altmış masa-saat demek; on dört saat açık bir kütüphanede yaklaşık yirmi altı masanın bütün gün kilitli kalması gibi.
> Varsayım üç: YerVar bunun yarısını geri kazanıyor. Bu da günde yüz seksen masa-saat, yani her gün altmış öğrenciye daha üç saatlik çalışma yeri. Yeni masa yok, donanım yok; sadece QR kâğıtları ve bir web sayfası.
> Görevli panelindeki "işgalden kurtarılan masa-saat" sayacı bunu canlı ölçüyor. [Demo önceyse: "az önce demoda gördüğünüz sayı bu." Sonraysa: "birazdan demoda göreceksiniz."]
> Ayşe artık merdivende değil, masasında.

**[2:50–3:00] Kapanış**

> Kütüphanede yer yok değil; yer var ama boş duruyor. YerVar, çantaların tuttuğu masaları öğrencilere geri veriyor.

[Bir saniye durun, teşekkür edin.]

### Masa-saat hesabı (slayt için açık hâli)

Buradaki tüm sayılar **varsayımdır**, ölçülmüş PAÜ verisi değildir.

| # | Varsayım | Değer |
|---|---|---|
| V1 | Kütüphanedeki çalışma masası | 400 |
| V2 | Sınav haftasında eşyalı-boş duran masa oranı | %30 → 120 masa |
| V3 | Eşyalı-boş masa başına günlük ortalama boş süre | 3 saat |
| V4 | Kütüphanenin günlük açık kalma süresi | 14 saat (08:00–22:00) |
| V5 | YerVar'ın geri kazandığı pay (otomatik boşaltma + yanan rezervasyon) | %50 |
| V6 | Bir öğrencinin tipik çalışma oturumu | 3 saat (= sistemdeki maks. oturum) |

Hesap:
1. Boşa giden süre: 120 masa × 3 saat = **360 masa-saat/gün**
2. Karşılaştırma için: 360 ÷ 14 saat ≈ **26 masa** bütün gün kilitli
3. Geri kazanılan: 360 × %50 = **180 masa-saat/gün**
4. Öğrenci karşılığı: 180 ÷ 3 saat = **günde 60 öğrenci** daha masa buluyor
5. 7 günlük bir sınav haftasında: 180 × 7 = **1.260 masa-saat ≈ 420 çalışma oturumu**

Canlı bağlantı: görevli panelindeki sayaç da aynı birimi ölçer. Her yanma ya da otomatik boşaltmada masanın oturum bitişine kalan süresi (oturum başlamadıysa maks. oturum süresi) sayaca eklenir.

---

## 4. Jürinin sorabileceği sorular

**1. "QR'ın fotoğrafını çekip arkadaşına atsa, evden yer tutamaz mı?"**
Tutamaz. Kapı QR'ı okutulurken telefonun konumu kütüphaneye 100 metreden uzaksa giriş reddedilir. Masa QR'ı da ancak kapıdan geçtikten sonraki 10 dakika içinde çalışır. Rezervasyon kişiye bağlı; masaya başkası oturamaz. Demoda konumu simüle ediyoruz, çünkü sahnedeki laptop kütüphanede değil.

**2. "Öğrenciler sistemi kandırırsa? Telefonu olmayan ne yapacak?"**
Kandırmanın en yaygın yolu "çantayı bırakıp gitmek", ve sistem tam bunu yakalıyor: mola süreli, aşınca masa kendiliğinden boşalıyor. Uzun süre hareketsiz kalanlara "Hâlâ burada mısın?" sorusu gidiyor; 15 dakika cevap gelmezse masa şüpheli olarak görevliye düşüyor. Gelmeyen, geciken ve gürültü yapan güven skoru kaybediyor, skoru düşenin rezervasyon hakkı daralıyor ya da kapanıyor. Asılsız şikâyet edenin de puanı düşüyor. Telefonu olmayan öğrenciler için bir sonraki adımımız görevli bankosundan onun adına işlem yapmak. Bugünkü sürümde akıllı telefon gerekiyor; üniversite öğrencilerinin neredeyse tamamında var.

**3. "Gizlilik ve KVKK?"**
Prototipte gerçek öğrenci verisi yok; tüm kullanıcılar uydurma örnek kişiler. Şikâyet eden anonim: şikâyet edilen kişi ve görevli onun kim olduğunu görmez. Konum yalnızca kapı QR'ı okutulduğu an "kütüphanede mi" kontrolü için kullanılıyor. Yapay zekâya yalnızca şikâyetin ya da isteğin metni gidiyor, kimlik bilgisi gitmiyor. Gerçek kurulumda giriş üniversitenin kendi hesabıyla yapılır ve veri üniversitede kalır.

**4. "Yapay zekâ pahalıya patlarsa ya da çökerse?"**
Kullandığımız hızlı Gemini modeli çağrı başına çok kısa metin işliyor; maliyeti önemsiz. Her çağrının 5 saniyelik zaman aşımı var. Anahtar yoksa, hata, zaman aşımı ya da bozuk cevap gelirse kural tabanlı yedek devreye giriyor ve sistem hiç durmuyor. Model masa da seçmiyor; seçimi algoritma yapıyor, model yalnızca filtre ve açıklama üretiyor. Model olmayan bir masa kodu uydursa bile kabul edilmiyor.

**5. "Ölçeklenir mi, kurulum maliyeti ne?"**
Donanım, sensör ya da kamera yok. Gereken şeyler: her masaya bir QR kâğıdı, kapıya ve çıkışa birer QR, bir web sunucusu. Öğrenci uygulama indirmiyor, tarayıcıdan açıyor. Yeni bir kütüphane ya da kat eklemek için masa listesini (konum, priz, cam kenarı, cephe) girmek yeterli. Prototip veriyi bellekte tutuyor; gerçek kurulumda bir veritabanı eklenir, mimari aynı kalır.
