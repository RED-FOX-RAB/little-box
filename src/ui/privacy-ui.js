// Aevum - the privacy policy (Gizlilik Politikası, KVKK / GDPR notice; owner 2026-12-02). A modal opened from a small
// link in the main menu corner, from the sign-in screen and by the address ?gizlilik. The text follows what the code
// really collects (see the data inventory of 2026-12-02): change it together with the code. Turkish is the original;
// English is shown when the game language is English.
import { LANG, tr } from '../i18n.js';

const h = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = String(text); return e; };
export const PRIVACY_DATE = '2026-12-03';

// [heading, [paragraph or [list items]]]
const TR = [
  ['Kısaca', [
    'Aevum ücretsiz, reklamsız bir tarayıcı oyunudur. Verilerini satmayız, reklam veya analitik (izleme) aracı kullanmayız. Yalnızca oyunun çalışması, çok oyunculu maçlar, sıralama, kötüye kullanımın önlenmesi ve hataların düzeltilmesi için gereken verileri tutarız.',
    'Bu metin 6698 sayılı Kişisel Verilerin Korunması Kanunu (KVKK) ve Avrupa Birliği Genel Veri Koruma Tüzüğü (GDPR) kapsamında aydınlatma amacıyla hazırlanmıştır. Veri sorumlusu, oyunu geliştiren Siber Sörfçü\'dür.',
  ]],
  ['Hangi verileri topluyoruz', [
    ['Hesap: Google ile giriş yaptığında Google\'dan hesap kimliğin, e-posta adresin ve görünen adın gelir. E-posta adresin yalnızca giriş için kullanılır, diğer oyunculara gösterilmez ve oyun sunucusunda saklanmaz. Görünen adın sadece oyuncu adı önermek için kullanılır.',
     'Oyuncu bilgilerin: seçtiğin oyuncu adı ve avatar, TP puanın, rank puanın ve seviyen, oynadığın, dereceli ve kazandığın maç sayısı, maç geçmişin (maçtaki oyuncuların adları, takımlar ve sonuç), bulut kayıtların ve arkadaş listen.',
     'Rank doğrulaması: kötüye kullanımı önlemek için sunucu, yalnızca maç sırasında ve yalnızca bellekte, rakiplerin aynı cihazı (tarayıcı kimliği) veya aynı ağı (IP adresi) kullanıp kullanmadığını karşılaştırır; bu karşılaştırmaya ait hiçbir bilgi saklanmaz.',
     'Sohbet: Genel Sohbet\'e ve oda sohbetine yazdığın mesajlar ile gönderdiğin satırların bir kaydı. Sohbet herkese açıktır.',
     'Geri bildirim: @claude ile gönderdiğin mesajlar ve kamera düğmesini açtıysan o anki oyun sahnesinin bir ekran görüntüsü (yalnızca 3D sahne, en fazla 960 piksel genişlikte).',
     'Teknik kayıtlar: çok oyunculu maçlarda senkron bozulursa oyunun sürümü, harita, oyuncu adları ve oyun durumunun özetleri (tarayıcı motorunun türü dahil).',
     'İstatistik: tarayıcında rastgele üretilen bir kimlik ve oyundaki durumun (menü, tek oyunculu, çok oyunculu). Günlük istatistiklerde bu kimlik ve hesabın yalnızca kısaltılmış, tuzlanmış bir özet (hash) olarak tutulur.',
     'IP adresi: yalnızca kötüye kullanımı önlemek için kullanılır. Giriş yapmamış ziyaretlerde en fazla 1 saat sunucu belleğinde kalır. Kuralları çiğnediği için yasaklanan bir hesabın kullandığı IP adresleri 30 gün boyunca engellenir ve yasak kaydında tutulur.'],
  ]],
  ['Kimler görebilir', [
    ['Diğer oyuncular: oyuncu adın, avatarın, TP puanın, rank puanın ve kademen, maç ve galibiyet sayın, çevrimiçi olup olmadığın, haftalık sıralamadaki ve rank sıralamasındaki yerin ve sohbet mesajların. Aynı odadaki oyuncular maç sırasında oyuncu kimliğini de görür.',
     'Geliştirici: geri bildirimlerin ve ekran görüntülerin, sohbet kayıtların, senkron kayıtları, yasak kayıtları ve toplu istatistikler. Bunlar yalnızca oyunu düzeltmek, geliştirmek ve kurallara uyulmasını sağlamak için kullanılır.',
     'Verilerini başka hiç kimseyle paylaşmayız ve satmayız. Yasal bir zorunluluk olursa yetkili makamlara bildirim yapılabilir.'],
  ]],
  ['Nerede saklanıyor', [
    ['Google Firebase (Authentication ve Firestore): hesabın, profilin, kayıtların, maç geçmişin, sohbet ve geri bildirim kayıtların.',
     'Render: oyun sunucusu. Odalar, davetler ve çevrimiçi listesi yalnızca sunucu belleğinde tutulur.',
     'jsDelivr: oyunun dosyaları buradan yüklenir. Google Fonts: yazı tipleri buradan yüklenir. Bu hizmetler, sayfayı açtığında IP adresini kendi kurallarına göre görebilir.',
     'Bağışlar: "Aevum\'a Destek Ol" bağlantısı Buy Me a Coffee sayfasını açar. Bağış orada, onların kurallarıyla işlenir; kart ve ödeme bilgilerin bize gelmez. Bağış oyunda bir avantaj vermez.'],
    'Bu hizmetlerin sunucuları Türkiye dışında, örneğin ABD veya Avrupa\'da olabilir. Oyunu kullanarak verilerinin bu hizmetlere aktarılmasına açık rıza vermiş olursun.',
  ]],
  ['Ne kadar süre', [
    ['Genel Sohbet ekranda son 80 mesajı gösterir. Haftalık sıralama son 7 günü tutar.',
     'Bulut kayıtlarından en fazla 30 tanesi tutulur, eskileri kendiliğinden silinir.',
     'Odalar, davetler ve çevrimiçi bilgisi birkaç dakika ile birkaç saat arasında bellekten silinir.',
     'Hesabın, profilin, maç geçmişin, sohbet ve geri bildirim kayıtların, silinmesini isteyene kadar tutulur.'],
  ]],
  ['Çerezler ve tarayıcı verileri', [
    'Oyun çerez kullanmaz. Ayarların, oturumun, bilgisayarındaki kayıtlar ve gördüğün sohbetlerin bir kopyası tarayıcının kendi depolama alanında (localStorage ve IndexedDB) tutulur. Bunlar senin cihazında kalır; tarayıcının site verilerini temizleyerek silebilirsin.',
  ]],
  ['Hakların', [
    'KVKK 11. madde ve GDPR kapsamında verilerinin işlenip işlenmediğini öğrenme, bir kopyasını isteme, düzeltilmesini veya silinmesini isteme ve işlenmesine itiraz etme hakların vardır.',
    'Bu taleplerin için, hesabının ve verilerinin silinmesi dahil, oyun içi sohbete @claude ile yazabilir ya da github.com/flickrz/aevum-rts üzerinden bize ulaşabilirsin.',
  ]],
  ['Çocuklar', [
    'Oyunu her yaştan oyuncu oynayabilir. 13 yaşından küçüksen oyunu bir ebeveynin veya velinin izniyle oyna. Sohbette telefon, adres, okul veya şifre gibi kişisel bilgilerini asla paylaşma.',
  ]],
  ['Değişiklikler', [
    'Bu metni oyun değiştikçe güncelleyebiliriz. Güncel hali her zaman burada olur; önemli değişiklikleri Duyurular bölümünde de bildiririz.',
  ]],
];

const EN = [
  ['In short', [
    'Aevum is a free browser game with no ads. We do not sell your data and use no ads or analytics (tracking) tools. We only keep the data the game needs to run, for multiplayer matches and rankings, to stop abuse and to fix bugs.',
    'This notice is written under the Turkish Personal Data Protection Law No. 6698 (KVKK) and the EU General Data Protection Regulation (GDPR). The data controller is Siber Sörfçü, who develops the game.',
  ]],
  ['What we collect', [
    ['Account: when you sign in with Google we receive your account id, e-mail address and display name. Your e-mail is used only to sign in; it is never shown to other players and not stored on the game server. Your display name is only used to suggest a player name.',
     'Player data: the player name and avatar you choose, your TP, rank rating and level, the number of matches and rated matches you played and won, your match history (the names of the players in a match, teams and result), your cloud saves and your friends list.',
     'Rank verification: to prevent abuse, the server compares, only during a match and only in memory, whether opponents use the same device (browser id) or network (IP address); none of this is stored.',
     'Chat: the messages you write in the General Chat and in room chats, and a log of the lines you send. The chat is public.',
     'Feedback: messages you send with @claude and, if you turned on the camera button, a screenshot of the game scene at that moment (only the 3D scene, at most 960 pixels wide).',
     'Technical reports: when a multiplayer match goes out of sync, the game version, the map, the player names and summaries of the game state (including the browser engine family).',
     'Statistics: a random id created in your browser and what you are doing (menu, single player, multiplayer). Daily statistics keep this id and your account only as a short salted hash.',
     'IP address: used only to stop abuse. For visits without sign-in it stays in server memory for at most 1 hour. The IP addresses used by an account banned for breaking the rules are blocked for 30 days and kept in the ban record.'],
  ]],
  ['Who can see it', [
    ['Other players: your player name, avatar, TP, rank rating and tier, number of matches and wins, whether you are online, your place in the weekly and ranked leaderboards and your chat messages. Players in the same room also see your player id during a match.',
     'The developer: your feedback and screenshots, chat logs, sync reports, ban records and overall statistics, used only to fix and improve the game and to keep the rules.',
     'We share your data with no one else and never sell it. Authorities may be informed if the law requires it.'],
  ]],
  ['Where it is stored', [
    ['Google Firebase (Authentication and Firestore): your account, profile, saves, match history, chat and feedback logs.',
     'Render: the game server. Rooms, invites and the online list are kept only in server memory.',
     'jsDelivr: the game files load from here. Google Fonts: the fonts load from here. These services may see your IP address under their own rules when you open the page.',
     'Donations: the "Support Aevum" link opens a Buy Me a Coffee page. Donations are handled there, under their rules; your card and payment details never reach us. A donation gives no advantage in the game.'],
    'The servers of these services may be outside Turkey, for example in the USA or Europe. By using the game you give your explicit consent to your data being transferred to them.',
  ]],
  ['How long', [
    ['The General Chat shows the last 80 messages; the weekly ranking keeps the last 7 days.',
     'At most 30 cloud saves are kept; older ones are deleted automatically.',
     'Rooms, invites and online status leave memory within minutes to hours.',
     'Your account, profile, match history, chat and feedback logs are kept until you ask for them to be deleted.'],
  ]],
  ['Cookies and browser data', [
    'The game uses no cookies. Your settings, your session, saves on this computer and a copy of the chats you saw are kept in your browser\'s own storage (localStorage and IndexedDB). They stay on your device; clearing the site data in your browser removes them.',
  ]],
  ['Your rights', [
    'Under KVKK article 11 and the GDPR you can ask whether your data is processed, get a copy, have it corrected or deleted, and object to its processing.',
    'For these requests, including deleting your account and data, write to @claude in the game chat or reach us at github.com/flickrz/aevum-rts.',
  ]],
  ['Children', [
    'Players of any age can play. If you are under 13, play with the permission of a parent or guardian. Never share personal details such as your phone, address, school or password in the chat.',
  ]],
  ['Changes', [
    'We may update this notice as the game changes. The current version is always here, and important changes are announced in the News.',
  ]],
];

let openEl = null;
export function openPrivacy(ui) {
  // (#ui, not the menu box: a menu redraw must not take it away)
  const host = document.getElementById('ui') || document.body;
  if (openEl && openEl.isConnected) return;
  const ov = h('div', 'news-ov priv-ov');
  const p = h('div', 'news-modal panel priv-modal');
  p.setAttribute('role', 'dialog'); p.setAttribute('aria-label', tr('Gizlilik Politikası'));
  const esc = (e) => { if (e.key === 'Escape') { e.stopPropagation(); close(); } };
  const close = () => { ov.remove(); openEl = null; document.removeEventListener('keydown', esc, true); };
  document.addEventListener('keydown', esc, true);
  ov.onclick = (e) => { if (e.target === ov) close(); };
  const x = h('button', 'news-x', '✕'); x.type = 'button'; x.title = tr('Kapat');
  x.onclick = () => { try { ui._click(); } catch (e) { /* */ } close(); };
  p.append(x, h('h2', '', tr('Gizlilik Politikası')));
  const dt = PRIVACY_DATE.split('-');
  p.append(h('div', 'news-date priv-date', (LANG === 'en' ? 'Last updated: ' : 'Son güncelleme: ') + dt[2] + '.' + dt[1] + '.' + dt[0]));
  for (const [head, parts] of (LANG === 'en' ? EN : TR)) {
    p.append(h('h3', 'priv-h', head));
    for (const part of parts) {
      if (Array.isArray(part)) { const ul = h('ul', 'priv-ul'); for (const li of part) ul.append(h('li', '', li)); p.append(ul); }
      else p.append(h('p', 'news-p priv-p', part));
    }
  }
  ov.append(p); host.append(ov); openEl = ov;
  return close;
}

// the small link: <a> styled by the caller
export function privacyLink(ui, cls) {
  const a = h('a', cls || 'priv-link', tr('Gizlilik'));
  a.href = '?gizlilik'; a.title = tr('Gizlilik Politikası');
  a.onclick = (e) => { e.preventDefault(); try { ui._click(); } catch (er) { /* */ } openPrivacy(ui); };
  return a;
}

export default { openPrivacy, privacyLink, PRIVACY_DATE };
