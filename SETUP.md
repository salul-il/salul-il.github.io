# הקמת מוסדית: מדריך צעד אחר צעד

זמן משוער: שעה עד שעה וחצי, פעם אחת. כל השירותים חינמיים.

**איך הגישה עובדת:**
- מי שרוצה להשתמש במוסדית שולח **בקשת הצטרפות**: שם, אימייל, סיסמה ולמה דרושה לו גישה.
- החשבון נוצר במצב **ממתין לאישור**, ואי אפשר לשמור או לראות בו נתונים עד שאתה מאשר אותו.
- אתה, כמנהל, מאשר, דוחה או חוסם משתמשים בעמוד **ניהול**, ויכול לצפות בנתונים של כל המשתמשים.
- כל שאר המשתמשים רואים רק את הנתונים של עצמם.
- את עמוד הניהול אפשר להפעיל רק אחרי כניסה עם אימות דו-שלבי. כך גם מי שיגלה את הסיסמה שלך לא יוכל לראות את הנתונים של כולם.

| שירות | בשביל מה |
|---|---|
| GitHub | שומר את הקוד ומגיש את האתר (GitHub Pages), ומריץ את המשימה השבועית |
| Supabase | משתמשים, כניסה ושמירת הנתונים |
| Brevo | שליחת מיילים (אישור הרשמה, קודים, איפוס סיסמה) |
| Google Cloud | כפתור „כניסה עם Google” |
| Cloudflare Turnstile | בדיקה נגד בוטים בטופסי הכניסה וההרשמה (מומלץ) |

בכל מקום במדריך:
- כתובת האתר: `https://salul-il.github.io/` (מאגר `salul-il/salul-il.github.io` בארגון salul-il)
- `REF` = מזהה פרויקט ה-Supabase (מופיע בכתובת שלו, למשל `abcdefghijklmnop`)

---

## שלב 1: GitHub

1. נרשמים ב-https://github.com/signup.
   - מומלץ להפעיל מיד אימות דו-שלבי: Settings → Password and authentication.
2. יוצרים מאגר (repository) חדש: לוחצים על **+** למעלה → **New repository**.
   - שם: `mosdit`
   - **Public**. בתוכנית החינמית, GitHub Pages עובד רק במאגר ציבורי. אין בקוד סודות, והנתונים מוגנים ב-Supabase.
   - לוחצים **Create repository**.
3. מעלים את הקבצים: בעמוד המאגר לוחצים **uploading an existing file**.
   - גוררים לחלון את כל התוכן של תיקיית `mosdit-site`: את `index.html`, `config.js`, `SETUP.md` ואת התיקיות `assets` ו-`supabase`.
   - לוחצים **Commit changes**.
4. את קובץ המשימה השבועית יוצרים ידנית, כי מחשבים מסתירים תיקיות ששמן מתחיל בנקודה:
   - **Add file → Create new file**
   - בשם הקובץ מקלידים בדיוק: `.github/workflows/keepalive.yml`
   - מדביקים את התוכן של הקובץ עם אותו שם מהתיקייה.
   - **Commit changes**.
5. מפעילים את האתר: **Settings → Pages**.
   - ב-Source בוחרים **Deploy from a branch**, ענף `main`, תיקייה `/ (root)`, ולוחצים **Save**.
   - אחרי דקה-שתיים האתר זמין בכתובת `https://salul-il.github.io/`.

## שלב 2: Supabase, הפרויקט ומסד הנתונים

1. נרשמים ב-https://supabase.com (אפשר עם חשבון ה-GitHub).
2. **New project**:
   - שם: `mosdit`
   - סיסמת מסד נתונים חזקה. שומרים אותה במקום בטוח.
   - אזור: **Central EU (Frankfurt)**, הקרוב לישראל.
3. אחרי שהפרויקט מוכן: **SQL Editor → New query**.
   - מדביקים את כל התוכן של `supabase/schema.sql` ולוחצים **Run**.
   - צריכה להופיע ההודעה „Success”.
   - באותה דרך מריצים, לפי הסדר: `supabase/activity-log.sql`, `supabase/audit-log.sql` (יומן פעולות שאי אפשר למחוק), `supabase/privacy.sql` (מחיקת כל הנתונים של משתמש, ובלי תמונת פרופיל מ-Google), `supabase/account-data.sql` (הורדת כל הנתונים ומחיקת חשבון לפי בקשה), `supabase/support.sql` (פניות למנהל המערכת), `supabase/client-errors.sql` (רישום תקלות טכניות, בלי פרטי משתמש), `supabase/docs-vault.sql` (מסמכים וסיכום במייל), `supabase/setup-request.sql` (אשף הכניסה הראשונה), `supabase/export-control.sql` (מספר לכל קובץ שמורד, והרשאות הורדה והדפסה) ו-`supabase/site-content.sql` (הסברים, מרכז מידע ומועדים, בלי התוכן עצמו).
4. בתפריט **Project Settings → API** (או בכפתור **Connect**) מעתיקים שני ערכים:
   - **Project URL**, למשל `https://REF.supabase.co`
   - המפתח **anon** / **publishable**
   - ⚠️ את המפתח **service_role** / **secret** לא מעתיקים לשום מקום. הוא נותן גישה מלאה לכל הנתונים.

## שלב 3: חיבור האתר ל-Supabase

1. ב-GitHub פותחים את הקובץ `config.js` ולוחצים על העיפרון (Edit).
2. ממלאים:
   - `supabaseUrl: "https://REF.supabase.co"`
   - אותה כתובת גם ב-`index.html`, בשורת ה-Content-Security-Policy, אחרי `connect-src`
   - `supabaseAnonKey: "..."` (המפתח מהשלב הקודם)
3. **Commit changes**.
4. ב-Supabase, בתפריט **Authentication → URL Configuration**:
   - **Site URL**: `https://salul-il.github.io/`
   - **Redirect URLs** → Add URL: `https://salul-il.github.io/**`

## שלב 4: שליחת מיילים (Brevo)

השרת המובנה של Supabase שולח מיילים רק לחברי הצוות של הפרויקט, ובכמות קטנה מאוד. כדי שכל מי שנרשם יקבל מייל, צריך שירות שליחה. Brevo חינמי עד 300 מיילים ביום.

1. נרשמים ב-https://www.brevo.com.
2. **Senders, Domains & Dedicated IPs → Senders → Add a sender**.
   - מוסיפים את כתובת המייל שממנה יישלחו המיילים, ומאשרים אותה דרך המייל שמגיע.
3. **SMTP & API → SMTP**:
   - לוחצים **Generate a new SMTP key**. שם: `Mosdit`. Expiry: **No expiration**.
   - רושמים את השרת `smtp-relay.brevo.com`, הפורט `587`, את ה-Login ואת המפתח.
4. ב-Supabase: **Authentication → Emails → SMTP Settings** → **Enable custom SMTP**.
   - Sender email: הכתובת שאישרת. Sender name: `מוסדית`.
   - Host: `smtp-relay.brevo.com`, Port: `587`, Username: ה-Login, Password: מפתח ה-SMTP.
   - שומרים.
5. **Authentication → Rate Limits**: מעלים את „emails sent per hour” ל-30.
6. מפתח נוסף בשביל ההתראה אליך על בקשות חדשות: ב-Brevo, **SMTP & API → API Keys → Generate a new API key**.
   - שם: `מוסדית`.
   - מעתיקים את המפתח (מתחיל ב-`xkeysib-`) ושומרים אותו. משתמשים בו בשלב 9.
   - Expiry: **No expiration**. Access: **Restricted**, ורק **Transactional email → All**.
   - ⚠️ Brevo מבטל מפתח (SMTP או API) שלא השתמשו בו 90 יום. המשימה בשלב 8 משתמשת בשניהם פעם בחודש כדי למנוע את זה.
7. **Authentication → Emails → Templates**. כדי שהכניסה עם קוד תעבוד, צריך שהקוד יופיע במייל:
   - **Magic Link**: מחליפים את גוף המייל ב:
     ```html
     <div dir="rtl"><h2>הקוד שלך לכניסה למערכת מוסדית</h2><p style="font-size:28px;letter-spacing:4px"><b>{{ .Token }}</b></p><p>אם לא ביקשת להיכנס, אפשר להתעלם מהמייל.</p></div>
     ```
   - **Confirm signup**:
     ```html
     <div dir="rtl"><h2>ברוכים הבאים למערכת מוסדית</h2><p><a href="{{ .ConfirmationURL }}">לחצו כאן לאימות כתובת המייל</a></p><p>או הקלידו את הקוד: <b>{{ .Token }}</b></p><p>אחרי האימות, הבקשה שלך תועבר לאישור מנהל המערכת.</p></div>
     ```
   - **Reset Password**:
     ```html
     <div dir="rtl"><h2>איפוס סיסמה למערכת מוסדית</h2><p><a href="{{ .ConfirmationURL }}">לחצו כאן לבחירת סיסמה חדשה</a></p><p>אם לא ביקשת, אפשר להתעלם מהמייל.</p></div>
     ```

## שלב 5: הגדרות אבטחה ב-Supabase

**Authentication → Sign In / Providers → Email**:
- ✅ **Confirm email**: חובה לאשר את המייל לפני כניסה.
- ✅ **Secure email change**
- ✅ **Secure password change**
- **Minimum password length**: `12`
- **Password requirements**: Lowercase, uppercase letters, digits and symbols
- **Leaked password protection**: חוסם סיסמאות שדלפו ברשת. זמין רק בתוכנית בתשלום, אז אפשר לדלג.

**Authentication → Multi-Factor**: לוודאים ש-**TOTP (App Authenticator)** מופעל. ברירת המחדל היא מופעל.

## שלב 6: כניסה עם Google

1. נכנסים ל-https://console.cloud.google.com ויוצרים פרויקט חדש בשם `Mosdit`.
2. **APIs & Services → OAuth consent screen**:
   - סוג **External**, שם האפליקציה `Mosdit` (או מוסדית) ומייל לתמיכה.
   - שומרים, ולוחצים **Publish app**.
3. **APIs & Services → Credentials → Create credentials → OAuth client ID**:
   - סוג **Web application**.
   - **Authorized JavaScript origins**: `https://salul-il.github.io`
   - **Authorized redirect URIs**: `https://REF.supabase.co/auth/v1/callback`
   - לוחצים **Create** ומעתיקים את ה-Client ID ואת ה-Client secret.
4. ב-Supabase: **Authentication → Sign In / Providers → Google**.
   - מפעילים, מדביקים את ה-Client ID ואת ה-Client secret, ושומרים.

## שלב 7: הגנה מבוטים (Cloudflare Turnstile, מומלץ)

1. נרשמים ב-https://dash.cloudflare.com ונכנסים ל-**Turnstile → Add widget**.
   - שם: `Mosdit`
   - Hostname: `salul-il.github.io`
   - מצב: **Managed**
2. מקבלים שני מפתחות:
   - את ה-**Site key** שמים ב-`config.js`: `captchaSiteKey: "..."`.
   - את ה-**Secret key** שמים ב-Supabase: **Authentication → Attack Protection → Enable Captcha protection → Cloudflare Turnstile**.
3. ⚠️ חשוב להפעיל את שני הצדדים. אם רק Supabase מוגדר, אף אחד לא יוכל להיכנס. אם רק `config.js` מוגדר, הבדיקה לא באמת אוכפת כלום.

## שלב 8: המשימה השבועית

1. ב-GitHub: **Actions → Keep Supabase awake → Run workflow**.
2. אחרי כחצי דקה הריצה צריכה להופיע עם ✓ ירוק.
3. מעכשיו היא רצה לבד בימי שני וחמישי. אם ריצה תיכשל, GitHub ישלח לך מייל.
4. כדי שמפתחות Brevo לא יפוגו, אותה משימה משתמשת בהם בתחילת כל חודש (שולחת אליך מייל קצר וקוראת ל-API). מגדירים פעם אחת ארבעה סודות ב-**Settings → Secrets and variables → Actions → New repository secret**:
   - `BREVO_SMTP_LOGIN`: ה-Login מ-SMTP & API → SMTP (למשל `xxxx@smtp-brevo.com`).
   - `BREVO_SMTP_KEY`: מפתח ה-SMTP.
   - `BREVO_API_KEY`: מפתח ה-API (מתחיל ב-`xkeysib-`).
   - `NOTIFY_EMAIL`: כתובת השולח שאישרת ב-Brevo. אליה יגיע המייל החודשי.
5. מריצים שוב **Run workflow**. בהרצה ידנית בודקים את המפתחות תמיד: צריך להגיע אליך מייל „בדיקה חודשית של מפתחות Brevo במערכת מוסדית”, ובריצה מופיעות השורות `SMTP key works.` ו-`API key works.`.
6. כשמחליפים מפתח ב-Brevo, מעדכנים גם את הסוד המתאים כאן.
7. משימה נוספת, **Site is up**, בודקת כל שעה שהאתר, המסד והכניסה עונים ושמבקר לא יכול לקרוא טבלאות. כשמשהו לא תקין GitHub שולח מייל. לבדיקה ידנית: **Actions → Site is up → Run workflow**.

## שלב 9: להפוך את עצמך למנהל

1. נכנסים לאתר ושולחים **בקשת הצטרפות** עם המייל שלך, ומאשרים את המייל שמגיע.
   - יופיע המסך „הבקשה ממתינה לאישור”. זה תקין: עדיין אין מנהל שיאשר.
2. ב-Supabase: **SQL Editor → New query**.
   - מדביקים את התוכן של `supabase/make-admin.sql`.
   - מחליפים בו את `YOUR-EMAIL@example.com` במייל שלך, ולוחצים **Run**.
   - בתוצאה צריכה להופיע שורה אחת עם `approved` ו-`admin`.
3. חוזרים לאתר ולוחצים **בדיקה שוב**. עכשיו נכנסים, ובסרגל העליון מופיע הכפתור **ניהול**.
4. מפעילים **אימות דו-שלבי**. לחשבון מנהל זו חובה, ולכן האתר מציג את מסך ההפעלה מיד אחרי הכניסה:
   - סורקים את הקוד באפליקציה כמו Google Authenticator או Microsoft Authenticator.
   - מקלידים את הקוד שמופיע באפליקציה.
   - בלי זה כל המערכת חסומה, גם לך.
   - אחר כך, בעמוד **חשבון ואבטחה**, כדאי לחבר מכשיר נוסף כגיבוי.
5. **התראה במייל על בקשה חדשה:** ב-Supabase, **SQL Editor → New query**.
   - מדביקים את התוכן של `supabase/notify-setup.sql`.
   - בשתי השורות המסומנות `<<<` מחליפים:
     - את `xkeysib-PASTE-YOUR-BREVO-API-KEY` במפתח ה-API מ-Brevo (שלב 4, סעיף 6).
     - את `sender@example.com` בכתובת השולח שאישרת ב-Brevo.
   - לוחצים **Run**. בתוצאה צריכות להופיע שלוש שורות.
   - המפתח נשמר מוצפן בכספת של Supabase (Vault), לא בקוד האתר.
6. ⚠️ **אם הטלפון עם אפליקציית האימות אבד**, לפי הסדר:
   - יש מכשיר גיבוי? נכנסים עם הקוד ממנו, ובעמוד **חשבון ואבטחה** מסירים את המכשיר שאבד.
   - שמרת את המפתח שהופיע בהפעלה? מקלידים אותו באפליקציית האימות בטלפון חדש, והקודים חוזרים.
   - אין אף אחד מהם? ב-Supabase, **SQL Editor → New query**, מריצים את השורה הבאה עם המייל שלך. בכניסה הבאה יופיע שוב מסך ההפעלה, והנתונים לא נפגעים:
     ```sql
     delete from auth.mfa_factors where user_id = (select id from auth.users where email = 'YOUR-EMAIL@example.com');
     ```
   - לכן חשוב לשמור על הגישה לחשבון Supabase עצמו, ולהפעיל גם בו אימות דו-שלבי עם מכשיר גיבוי.

## שלב 10: ניהול משתמשים ביום-יום

- בעמוד **ניהול** מוצגות קודם הבקשות הממתינות. המספר שעל הכפתור „ניהול” הוא כמה בקשות ממתינות.
- **אישור**: המשתמש יכול להיכנס ולעבוד מיד.
- **דחייה / חסימה**: המשתמש מאבד מיד את הגישה לנתונים, גם אם הוא באמצע עבודה. אפשר לאשר אותו מחדש מאוחר יותר.
- **צפייה בנתונים**: מציגה את הנושאים והחישובים של המשתמש, לקריאה בלבד.
- **מחיקת חשבון לגמרי**: ב-Supabase, **Authentication → Users** → בוחרים משתמש → **Delete user**. הנתונים שלו נמחקים יחד איתו.
- **התראה במייל:** כשמישהו מבקש להצטרף, נשלח מייל לכל המנהלים. המייל כולל את השם, האימייל, הסיבה שכתב וכפתור לעמוד הניהול.
  - המייל נשלח רק אחרי שהמבקש אימת את כתובת המייל שלו. כך בוטים עם כתובות מזויפות לא ממלאים לך את תיבת הדואר.
  - נשלח מייל אחד לכל בקשה, ולכל היותר 20 בשעה.
  - לא מגיע מייל? בודקים בתיקיית הספאם, ומוודאים ששלב 9 סעיף 5 בוצע. ב-Brevo, ב-**Transactional → Logs**, רואים כל מייל שנשלח.
  - להחלפת המפתח או הכתובות מריצים שוב את `notify-setup.sql` עם הערכים החדשים.

**לסגור לגמרי את הבקשות להצטרפות** (רק מי שאתה מוסיף ידנית יקבל חשבון):
1. ב-`config.js` משנים ל-`allowSignupRequests: false`. הלשונית „בקשת הצטרפות” תיעלם.
2. ב-Supabase: **Authentication → Sign In / Providers** → מכבים את **Allow new users to sign up**. זה חוסם הרשמות גם בשרת עצמו, לא רק באתר.
3. מוסיפים משתמש דרך **Authentication → Users → Add user → Send invitation**. אחרי שהוא מגדיר סיסמה, מאשרים אותו בעמוד הניהול.

## שלב 11: בדיקה

פותחים את `https://salul-il.github.io/` ובודקים:
- [ ] בקשת הצטרפות עם מייל אחר (למשל בחלון גלישה בסתר). מגיע מייל אישור, ואחרי הכניסה מופיע „ממתינה לאישור”.
- [ ] אחרי שהמשתמש השני אימת את המייל, מגיעה אליך התראה במייל על בקשה חדשה.
- [ ] בעמוד הניהול מאשרים את הבקשה. אחרי „בדיקה שוב” המשתמש השני נכנס.
- [ ] כניסה עם קוד למייל.
- [ ] כניסה עם Google.
- [ ] „שכחתי סיסמה”. מגיע קישור, ואפשר לבחור סיסמה חדשה.
- [ ] בעמוד **חשבון ואבטחה** מפעילים אימות דו-שלבי, יוצאים, ונכנסים שוב. צריך להתבקש קוד מהאפליקציה.
- [ ] המשתמש השני שומר חישוב. הוא לא רואה את החישובים שלך, ואתה רואה את שלו ב„צפייה בנתונים”.
- [ ] חוסמים את המשתמש השני. הוא מקבל מיד את המסך „הגישה לחשבון חסומה”.

---

## מה מגן על החשבון והנתונים

- **אישור מנהל:** חשבון חדש לא יכול לקרוא או לשמור נתונים עד שאתה מאשר אותו. משתמש לא יכול לאשר את עצמו: הכלל נאכף במסד הנתונים, לא רק באתר.
- **הפרדה בין משתמשים:** כל משתמש ניגש רק לשורות שלו (Row Level Security). הנתונים של כולם פתוחים רק למנהל, לקריאה בלבד, ורק בכניסה עם אימות דו-שלבי.
- **שקיפות:** בטופס בקשת ההצטרפות המשתמש מאשר שידוע לו שמנהל המערכת יכול לצפות בנתונים שלו.
- **אימות דו-שלבי:** משתמש שהפעיל אותו, הנתונים שלו נגישים רק אחרי הקוד מהאפליקציה, גם למי שיודע את הסיסמה. למנהלים זו חובה: בלי אימות דו-שלבי הם לא מגיעים לשום נתון. גם זה נאכף במסד הנתונים.
- **סיסמאות:** לפחות 12 תווים עם אות קטנה, אות גדולה, ספרה וסימן. הן נשמרות מוצפנות (bcrypt) ואף אחד לא יכול לקרוא אותן, גם לא אתה.
- **אישור מייל:** חובה לאשר את כתובת המייל לפני הכניסה הראשונה.
- **הגבלת ניסיונות:** Supabase מגביל ניסיונות כניסה חוזרים, ו-Turnstile חוסם בוטים.
- **ניתוק אוטומטי:** אחרי 30 דקות ללא פעילות (אפשר לבחור זמן אחר), ובכל מקרה אחרי 12 שעות מהכניסה. בעמוד „חשבון ואבטחה” יש גם כפתור לניתוק מכל המכשירים.
- **אבטחת הדפדפן:**
  - מדיניות אבטחה (CSP) מונעת טעינת קוד זר לאתר.
  - האתר לא נפתח בתוך אתר אחר (הגנה מ-clickjacking).
  - הנוסחאות בנושאים המותאמים מחושבות בלי להריץ קוד.
- **בלי סודות בקוד:** המפתח שב-`config.js` ציבורי מעצם הגדרתו, וכל ההרשאות נאכפות בשרת.

## להמשך

- **דומיין משלך** (למשל `mosdit.co.il`, בערך ‎$10–15 לשנה):
  - ב-GitHub: **Settings → Pages → Custom domain**.
  - אחר כך מעדכנים את הכתובת בשלבים 3, 6 ו-7.
- **מעבר לספק אחר:** כל התקשורת עם Supabase נמצאת בקובץ אחד, `assets/backend.js`, ורק אותו צריך להחליף.
