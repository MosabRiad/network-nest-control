# نشر «كرتي اونلاين» على خادم Ubuntu

الخادم: `191.45.12.60` — الموقع: `karty.tech` — النفق: `vpn.karty.tech` — شبكة النفق الداخلية: `10.143.0.0/16` (الخادم `10.143.0.1`).

> **مهم قبل البدء**
> - هذه الملفات كُتبت ولم تُجرَّب بعد على خادم حقيقي. نفّذها على الخادم الجديد قبل وضع أي راوتر عليه، وأرسل أي رسالة خطأ تظهر.
> - حزم FreeRADIUS و strongSwan و xl2tpd معروفة على `Ubuntu 24.04 LTS`. لم يُتحقَّق من توفرها بنفس الأسماء على `Ubuntu 26.04 LTS`؛ إن فشلت الخطوة 1 من `install.sh` فالأسلم إعادة تثبيت الخادم على 24.04.
> - لا تكتب كلمات المرور أو المفاتيح في أي محادثة. كلها تُولَّد على الخادم وتبقى عليه.

## ما الذي يعمل بعد تنفيذ هذا الدليل

| يعمل | لم يُربط بعد |
| --- | --- |
| صفحة تعريفية على `https://karty.tech` ودخول الإدارة من `https://karty.tech/login` | قراءة المشتركين واستهلاكهم من `radius_db` (تظهر الأعداد صفراً والقوائم فارغة) |
| تسجيل دخول حقيقي: الإدارة على الدومين الرئيسي، وكل مدير على دومين شبكته فقط | تطبيق حد المشتركين وتاريخ الانتهاء داخل FreeRADIUS |
| حفظ المدراء والسيرفرات والخطط والإعدادات في `platform_db` | قراءات الراوترات (ping، المعالج، المتصلون) وأزرار تشغيل/إيقاف الخدمات من اللوحة |
| قراءة معالج الخادم وذاكرته وقرصه وحالة FreeRADIUS والنفق في صفحة المراقبة | تسجيل الراوتر والدومين الفرعي على الخادم تلقائياً (ما زالا بأمر يُنسخ من اللوحة، القسمان 6 و7) |
| FreeRADIUS مع مفتاح خاص لكل راوتر، ونفق L2TP/IPsec بعنوان ثابت لكل راوتر | |
| جدار ناري ونسخ احتياطي يومي للقاعدتين | |

## تحديث خادم مثبَّت من قبل إلى هذه النسخة

```bash
cd /opt/karty && sudo -u karty git pull
sudo bash deploy/install.sh        # يضيف مفتاح الجلسات والخطط الأولى والأمر الجديد، ولا يغيّر كلمات المرور
sudo bash deploy/update.sh
sudo karty-create-admin admin      # يسألك عن كلمة مرور الإدارة مرتين
```

ثم افتح `https://karty.tech/login` وادخل بالاسم `admin` وكلمة المرور التي كتبتها.

## 1. سجلات DNS في هوستنجر

من **Domains ← karty.tech ← DNS / Nameservers** أضف ثلاثة سجلات من نوع `A` كلها تشير إلى `191.45.12.60`:

| الاسم | القيمة | الغرض |
| --- | --- | --- |
| `@` | `191.45.12.60` | الموقع الرئيسي |
| `vpn` | `191.45.12.60` | عنوان النفق للراوترات |
| `*` | `191.45.12.60` | الدومينات الفرعية للشبكات (و `www`) |

انتظر دقائق ثم تأكد: `ping vpn.karty.tech` يجب أن يرد من `191.45.12.60`.

افتح أيضاً في **جدار هوستنجر (VPS ← Firewall)** إن كان مفعّلاً: TCP `22`، `80`، `443` و UDP `500`، `4500` (و TCP `4443` إن استخدمت SSTP).

## 2. جلب الكود إلى الخادم

على الخادم:

```bash
ssh root@191.45.12.60
apt-get update && apt-get install -y git
git clone https://github.com/MosabRiad/network-nest-control.git /opt/karty
```

بديل لمرة واحدة: حمّل ملف ZIP من المحرّر وارفعه وفكّه في `/opt/karty`.

## 3. تجهيز الخادم (مرة واحدة)

```bash
cd /opt/karty/deploy
sudo bash install.sh
```

السكريبت يثبّت PostgreSQL و Caddy و FreeRADIUS وخادم L2TP/IPsec و Node.js 22، ينشئ القاعدتين وكلمات مرورهما في `/etc/karty/karty.env`، يولّد مفتاح IPsec في `/etc/karty/ipsec-psk`، ويضبط الجدار الناري. إعادة تشغيله لا تغيّر كلمات المرور الموجودة.

## 4. تشغيل الموقع

```bash
sudo bash /opt/karty/deploy/update.sh
```

يبني الموقع ويشغّله كخدمة دائمة (`karty-web`) على المنفذ الداخلي 3000، و Caddy يقدّمه على `https://karty.tech`. افتح العنوان في المتصفح للتأكد.

ثم أنشئ حساب الإدارة (كلمة المرور تُكتب على الخادم فقط ولا تظهر أثناء الكتابة):

```bash
sudo karty-create-admin admin
```

الدخول من `https://karty.tech/login`. لتغيير كلمة المرور لاحقاً أعد تنفيذ الأمر نفسه. بعد 5 محاولات دخول خاطئة يُقفل الحساب 15 دقيقة (العدد من **إعدادات النظام ← الأمان**).

## 5. ربط FreeRADIUS بقاعدة `radius_db`

اعرض كلمة مرور القاعدة (على الخادم فقط):

```bash
sudo grep RADIUS_DATABASE_URL /etc/karty/karty.env
```

افتح `sudo nano /etc/freeradius/3.0/mods-available/sql` واجعل هذه الأسطر كما يلي (أزل `#` من أولها إن وُجد):

```text
dialect = "postgresql"
driver = "rlm_sql_${dialect}"
server = "127.0.0.1"
port = 5432
login = "karty_radius"
password = "كلمة المرور من الملف أعلاه"
radius_db = "radius_db"
read_clients = yes
```

ثم:

```bash
sudo ln -sf ../mods-available/sql /etc/freeradius/3.0/mods-enabled/sql
sudo chown -h freerad:freerad /etc/freeradius/3.0/mods-enabled/sql
sudo freeradius -XC          # يجب أن ينتهي بـ "Configuration appears to be OK"
sudo systemctl restart freeradius
```

## 6. إضافة راوتر MikroTik

1. في اللوحة: **إعدادات النظام ← ربط MikroTik والريديس** أدخل مفتاح IPsec الناتج من `sudo cat /etc/karty/ipsec-psk` واحفظ.
2. **السيرفرات ← إضافة سيرفر** ثم افتح **السكريبت**.
3. تبويب **أوامر الخادم**: انسخ الأمر ونفّذه في طرفية الخادم. شكله:
   ```bash
   sudo karty-add-router 'server-name-1' '10.143.11.25' 'karty-xxxxxxxx' '...' '...'
   ```
4. تبويب **سكريبت التفعيل**: انسخه والصقه في Terminal المايكروتيك.
5. تحقق على الراوتر: `/interface l2tp-client print` يجب أن يظهر `R` (يعمل)، و `/ping 10.143.0.1`.

التبويبان يستخدمان نفس المفاتيح؛ انسخهما من نفس النافذة قبل إغلاقها. لحذف راوتر من الخادم: `sudo karty-remove-router '10.143.11.25' 'karty-xxxxxxxx'`.

**عن مفتاح IPsec:** راوترات MikroTik تتصل بـ L2TP/IPsec بمفتاح مشترك واحد للخادم (قيد في البروتوكول عندما لا يكون للراوتر عنوان إنترنت ثابت). الذي يختلف لكل راوتر: اسم مستخدم وكلمة مرور النفق، عنوانه الداخلي، مفتاح RADIUS وحساب API.

## 7. دومين فرعي لصفحة دخول شبكة

1. في اللوحة: عند **إضافة مدير** اكتب الدومين الفرعي (مثل `riyadh`) وكلمة مرور المدير، أو عدّلهما من صفحة المدير.
2. انسخ الأمر الظاهر في صفحة المدير ونفّذه على الخادم مرة واحدة:
   ```bash
   sudo karty-add-subdomain riyadh
   ```
3. افتح `https://riyadh.karty.tech`: تظهر صفحة الدخول باسم الشبكة. الشهادة تصدر تلقائياً عند أول زيارة.
4. يدخل المدير باسم المستخدم وكلمة المرور اللذين حددتهما، ويرى لوحة شبكته فقط. حسابه لا يعمل على الدومين الرئيسي ولا على دومين شبكة أخرى.

لإغلاق العنوان: `sudo karty-remove-subdomain riyadh`.

## 8. دخول الإدارة إلى الراوترات من خارج الشبكة

لا يُفتح أي منفذ Winbox على الإنترنت. أنشئ لنفسك حساب نفق بعنوان الإدارة `10.143.0.10`:

```bash
PASS=$(head -c 1024 /dev/urandom | tr -dc 'A-Za-z0-9' | head -c 24)
echo "\"admin-vpn\" * \"$PASS\" 10.143.0.10 # administration" | sudo tee -a /etc/ppp/chap-secrets >/dev/null
echo "كلمة مرور VPN الإدارة: $PASS"
```

على جهازك أضف اتصال **L2TP/IPsec بمفتاح مشترك**: الخادم `vpn.karty.tech`، المستخدم `admin-vpn`، كلمة المرور أعلاه، والمفتاح من `/etc/karty/ipsec-psk`. بعد الاتصال افتح Winbox على عنوان الراوتر الداخلي (مثل `10.143.11.25`).
الجدار الناري يسمح لعنوان الإدارة فقط بالوصول إلى الراوترات، ولا يسمح للراوترات بالوصول إلى بعضها.
ليقبل الراوتر Winbox من داخل النفق فقط: `/ip service set winbox address=10.143.0.0/24`.

## 9. SSTP (اختياري)

المنفذ 443 على هذا الخادم يستخدمه الموقع، لذلك يعمل SSTP على **4443** (وهو الافتراضي في إعدادات اللوحة). خادم SSTP على لينكس هو `accel-ppp` وغير موجود في حزم Ubuntu ويُبنى من المصدر:

```bash
sudo apt-get install -y build-essential cmake libssl-dev libpcre2-dev liblua5.1-0-dev
git clone https://github.com/accel-ppp/accel-ppp.git /usr/local/src/accel-ppp
mkdir /usr/local/src/accel-ppp/build && cd /usr/local/src/accel-ppp/build
cmake -DCMAKE_INSTALL_PREFIX=/usr -DCPACK_TYPE=Ubuntu24 -DRADIUS=FALSE -DBUILD_IPOE_DRIVER=FALSE -DBUILD_VLAN_MON_DRIVER=FALSE ..
make -j2 && sudo make install
sudo openssl req -x509 -newkey rsa:2048 -nodes -days 3650 -subj "/CN=vpn.karty.tech" \
  -keyout /etc/karty/sstp.key -out /etc/karty/sstp.pem
sudo install -m 644 /opt/karty/deploy/vpn/accel-ppp-sstp.conf /etc/accel-ppp.conf
sudo systemctl enable --now accel-ppp
sudo ufw allow 4443/tcp
```

هذه الخطوة الأقل تجربة في الدليل. إن لم تكن مضطراً لـ SSTP فابدأ بـ L2TP/IPsec وأضف SSTP لاحقاً. حسابات الراوترات نفسها (`/etc/ppp/chap-secrets`) تعمل للنوعين.

## 10. التحديث والنسخ الاحتياطي

- بعد أي تعديل على الموقع:
  ```bash
  cd /opt/karty && sudo -u karty git pull && sudo bash deploy/update.sh
  ```
- نسخة يومية للقاعدتين الساعة 03:15 في `/var/backups/karty` (تُحفظ 14 يوماً). نسخة فورية: `sudo karty-backup`.
- استرجاع: `sudo -u postgres pg_restore -c -d platform_db /var/backups/karty/platform_db-<التاريخ>.dump`.

## 11. عند ظهور مشكلة

| المشكلة | الأمر |
| --- | --- |
| لا يقبل الدخول | `sudo karty-create-admin admin` لتعيين كلمة مرور جديدة وفك القفل |
| الموقع لا يفتح | `sudo systemctl status karty-web` ثم `sudo journalctl -u karty-web -n 50` |
| الشهادة أو الدومين الفرعي | `sudo journalctl -u caddy -n 50` |
| الراوتر لا يتصل بالنفق | `sudo journalctl -u xl2tpd -u strongswan-starter -n 80` |
| المشترك لا يدخل | `sudo systemctl stop freeradius && sudo freeradius -X` (يعرض كل طلب؛ أوقفه بـ Ctrl+C ثم شغّل الخدمة) |
| حالة الجدار الناري | `sudo ufw status verbose` |

## محتويات المجلد

| الملف | الوظيفة |
| --- | --- |
| `install.sh` | تجهيز الخادم مرة واحدة |
| `update.sh` | بناء الموقع وإعادة تشغيله |
| `.env.example` | قالب إعدادات الموقع (بدون أسرار) |
| `caddy/Caddyfile` | الدومين والشهادات والدومينات الفرعية |
| `systemd/karty-web.service` | تشغيل الموقع كخدمة دائمة |
| `db/platform_schema.sql` | جداول `platform_db` |
| `vpn/` | إعدادات L2TP/IPsec و SSTP |
| `scripts/karty-*` | أوامر حساب الإدارة، إضافة/حذف الراوترات والدومينات الفرعية، والنسخ الاحتياطي |
