# מוסדית (Mosdit)

מרחב עבודה לחישובים לפי נושאים, עם דשבורד, מערכת כניסה (מייל וסיסמה, קוד למייל, Google), אימות דו-שלבי, ואישור מנהל לכל משתמש חדש.

הוראות ההקמה: [SETUP.md](SETUP.md).

| קובץ | תפקיד |
|---|---|
| `index.html` | מבנה הדף ומסך הכניסה |
| `config.js` | כתובת ומפתח של Supabase |
| `assets/app.js` | הדשבורד, הנושאים והמחשבונים |
| `CLAUDE.md` | רשימת המחשבונים, המודלים ופונקציות העזר הקיימים, והכלל: קודם שימוש חוזר בהם, ורק אחר כך חדש |
| `assets/auth.js` | כניסה, הרשמה, אימות דו-שלבי, עמוד החשבון |
| `assets/admin.js` | עמוד הניהול: אישור משתמשים, צפייה בנתונים ויומן פעולות |
| `assets/backend.js` | הקובץ היחיד שמדבר עם Supabase |
| `assets/expr.js` | חישוב בטוח של נוסחאות בנושאים מותאמים |
| `assets/calcs.js` | מחשבונים: ניתוח תשלומי מיתר, היקף משרה וחריגות, שכר ברוטו/נטו/עלות, שנתונים, ומסך מודל האיתנות (החישוב עצמו בשרת) |
| `assets/localfiles.js` | קבצים שנשמרים רק בדפדפן במכשיר (IndexedDB), לפי משתמש: דוחות מיתר והדפסות ריכוז תשלומים לפי חודש. לא נשלחים לשרת |
| `assets/search.js` | תיבת החיפוש: רק במה שכבר פתוח למשתמש. לא שולח דבר לשרת ולא רושם את מילות החיפוש |
| `assets/exports.js` | כל קובץ, הדפסה והעתקה שיוצאים מהאתר: רישום, סימן זיהוי, הרשאות ובירור מי הוריד |
| `assets/docs.js`, `assets/licensing-docs.js` | מסמכים ותאריכי תוקף, רישוי ומד מוכנות. הדרישות לפי נוהלי משרד החינוך הן בקובץ השני |
| `assets/account-data.js` | הורדת כל הנתונים של חשבון, מסך המחיקה (`#delete-data`) עם חלון האישור, ומחיקת חשבון לפי בקשה (המשתמש מבקש, מנהל מוחק) |
| `assets/validate.js` | בדיקת ספרת ביקורת לת״ז, ח״פ וע״ר. כל שדה עם `data-check="id|corp|amuta"` נבדק בהקלדה ולא נשלח כשהוא שגוי |
| `assets/license.js` | מה הרישיון כולל, עמוד „הרישיון והמוסדות שלי”, וטופס הרישיון בעמוד הניהול. האכיפה עצמה במסד |
| `assets/changelog.js` | מספר הגרסה והיסטוריית הגרסאות. בכל שינוי מוסיפים שורה (ראשי.תוספת.תיקון) |
| `assets/support.js` | פניות למנהל המערכת: כתיבה ותשובות למשתמש, ומענה למנהל |
| `assets/fonts/` | הגופן Assistant, מאוחסן באתר עצמו, והרישיון שלו |
| `assets/staffrules.js` | כללים וטבלאות של כוח אדם, עם מקור ותאריך לכל טבלה: משקלי אופק חדש, תנאי קידום, היקף מרבי, גמולי תפקיד ובגרות |
| `assets/ofek.js` | אופק חדש: תכנון פרופיל, קידום בדרגה וקובץ ההמרה. הנתונים בדף בלבד |
| `assets/people.js`, `assets/notice.js` | פרטי עובדים והודעה לעובד. מוצפן בסיסמה ונשמר בדפדפן בלבד |
| `assets/contrib.js` | שיעורי ההפרשות לפי סוג משרה, עם מקור ותאריך |
| `assets/timetable.js`, `assets/timetable.css` | מערכת שעות, תפקידים ותכנון משרה. נשמר בדפדפן בלבד, כי יש בו שמות עובדים |
| `assets/students.js` | מצבת תלמידים: קליטה, השוואה לתקצוב ורשימת עדכונים לדיווח. פרטי התלמידים בזיכרון הדף בלבד |
| `assets/student-card.js` | כרטיס תלמיד: אילו מסמכים התקבלו ומה חסר. בלי המסמכים עצמם |
| `assets/reforms.js` | טבלאות הרכב משרה לפי רפורמה (עוז לתמורה, אופק חדש) |
| `supabase/schema.sql` | טבלאות, כללי האבטחה, פונקציות הניהול, והרישיונות (תוקף, מודולים, מוסדות ותזכורות במייל) |
| `supabase/make-admin.sql` | הופך אותך למנהל (מריצים פעם אחת) |
| `supabase/notify-setup.sql` | מפעיל התראה במייל על בקשת הצטרפות חדשה |
| `supabase/notify-selected-admins.sql` | **לא מריצים כרגע.** צמצום ההתראה למנהלים עם `notify_requests` בלבד, שמור להמשך (M-088) |
| `supabase/harden-permissions.sql` | הידוק הרשאות על מסד קיים: הרשאות מינימום ל-`items`, ואימות דו-שלבי גם לקריאת הפרופיל (מריצים פעם אחת) |
| `supabase/support.sql` | הטבלה והכללים של הפניות למנהל (מריצים פעם אחת, אחרי `privacy.sql`; עד אז המסך מציע כתובת מייל) |
| `supabase/add-modules.sql` | מוסיף לרישיון את הנושאים `vacation`, `tln`, `timetable`, `ofek` על מסד קיים (מריצים פעם אחת, **לפני** שהם באתר: בלעדיו אי אפשר לשמור רישיון שכולל אותם) |
| `supabase/client-errors.sql` | רישום תקלות טכניות, בלי פרטי משתמש, על מסד קיים (מריצים פעם אחת) |
| `supabase/rename-secrets.sql` | שינוי שמות הסודות בכספת מ-`cnet_*` ל-`mosdit_*`, בלי לשנות ערכים (מריצים פעם אחת) |
| `supabase/tests/`, `scripts/test-db.sh` | בדיקות מסד: הפרדה בין משתמשים, סודות, תקלות, והתאמה בין כל הסקריפטים. רצות על PostgreSQL מקומי בלבד |
| `supabase/audit-log.sql` | יומן פעולות: המסד רושם בעצמו מי שינה מה ומתי, ואי אפשר למחוק (מריצים פעם אחת, אחרי `schema.sql`) |
| `supabase/export-control.sql` | הורדות והדפסות: מספר לכל קובץ, וחסימת הורדה, העתקה או הדפסה למשתמש (מריצים פעם אחת, אחרי `audit-log.sql`; עד אז הקבצים יורדים בלי מספר ואין חסימות) |
| `supabase/fix-license-modules.sql` | תיקון השמירה למשתמש רגיל עם רישיון על מסד קיים (מריצים פעם אחת) |
| `supabase/privacy.sql` | פרטיות: „מחיקת כל הנתונים שלי” מוחקת גם את יומן הפעילות, ותמונת הפרופיל מ-Google לא נשמרת (מריצים פעם אחת, אחרי `audit-log.sql` ולפני פרסום גרסה 1.5.6) |
| `supabase/setup-request.sql` | אשף הכניסה הראשונה (M-083): הטבלה של המוסדות שמשתמש חדש ביקש. מריצים אחרי `audit-log.sql`. עד אז האשף לא מוצג |
| `supabase/site-content.sql` | הסברים למסכים, מרכז מידע, מועדים ועזרה. המבנה בלבד: התוכן נשמר במסד ולא במאגר |
| `supabase/requests.sql` | אישורי הוצאות, חוזים ודיווחים, הזמנות וקריאות אחזקה של מוסד. מריצים רק אחרי `orgs.sql`, ואחריו שוב את `export-control.sql`. עד אז שני המסכים מוסתרים |
| `supabase/org-vault.sql`, `supabase/functions/org-vault/` | שמירה מוצפנת של ספקים, מוטבים, עובדים, תקציבים והעברות של מוסד (M-077). **לא מריצים עדיין**: התנאים וסדר ההפעלה ב-`supabase/functions/org-vault/README.md`. בלעדיו ארבעת המסכים מוסתרים |
| `supabase/docs-vault.sql` | סוג שורה ומודול למסמכים, וסיכום במייל למי שביקש (מריצים פעם אחת, לפני שהגרסה באתר) |
| `supabase/mail-in.sql` | כתובת מייל לכל מוסד והצעות למשימה (M-165). מריצים אחרי `audit-log.sql`, ואחריו שוב את `account-data.sql` ואת `support.sql`. לא פותח כתובת: ההפעלה מתוארת ב-`workers/mail-in/README.md` |
| `supabase/license-packages.sql` | חבילות רישיון שהמנהל מגדיר (M-116): שם, תוקף, מודולים ומספר מוסדות, בלי מחירים. מריצים אחרי `audit-log.sql`. עד אז כפתור „חבילות” והבחירה בטופס הרישיון לא מופיעים |
| `supabase/account-data.sql` | הורדת כל הנתונים ומחיקת חשבון (מריצים פעם אחת, אחרי `privacy.sql`). טבלה חדשה עם מידע של משתמש צריכה להתווסף גם לכאן: ל-`export_account`, ועם `on delete cascade` |
| `supabase/require-admin-2fa.sql` | אימות דו-שלבי חובה למנהלים, על מסד קיים (מריצים פעם אחת, אחרי שגרסה 1.5.7 באוויר) |
| `supabase/close-keepalive.sql` | סגירת הפונקציה `keepalive` למבקרים ולמשתמשים (M-142). מריצים **רק אחרי** המעבר לתוכנית Pro, ושוב אחרי כל הרצה של `schema.sql` |
| `supabase/orgs.sql` | בעלויות, מוסדות, תפקידים והזמנות (M-061, M-109). מוסיף טבלאות ופונקציות בלבד. עוד לא הופעל במסד החי, ועד אז מסך `#members` (`assets/members.js`) מוסתר |
| `supabase/tests/run.sh` | בדיקות ההפרדה של `orgs.sql`: מקים PostgreSQL זמני, מתקין את כל הסקריפטים ובודק מי רואה מה. לא נוגע במסד החי |
| `supabase/join-details.sql` | השלמת פרטי הצטרפות למי שנכנס לראשונה עם Google, על מסד קיים (מריצים פעם אחת, אחרי שגרסה 1.6 באוויר) |
| `.github/workflows/keepalive.yml` | שומר על פרויקט ה-Supabase פעיל |

## איפה עצרנו (20.12.2026)

חדש היום:
- [ ] **כתובת האתר באנגלית mosdit**: לשנות את שם הארגון ב-GitHub מ-`salul-il` (ואת המאגר ל-`<שם>.github.io`). אחר כך לעדכן את הכתובת ב: `cnet_site_url` בכספת, Supabase URL Configuration, ‏Google OAuth (JavaScript origins), ‏Google Search Console (אימות בעלות מחדש), Turnstile (Hostname), ‏privacy.html, ‏SETUP.md
- [ ] **אימות דו-שלבי בשתי דרכים**: Google Authenticator (קיים) או SMS לנייד, עם קישור בהודעה שמאשר את הכניסה במחשב. ממתין לבחירת ספק SMS
- [x] פונקציות הרישיונות והמוסדות שהיו רק במסד החי (`admin_set_license`, ‏`send_license_reminders`, ‏`user_add_institution`, ‏`today_il`) נמצאות עכשיו ב-`schema.sql`, זהות למסד החי (23.12.2026)
- [x] משתמש רגיל עם רישיון יכול לשמור בכל נושא שכלול ברישיון שלו, ומשימות תמיד (`fix-license-modules.sql`, גרסה 1.5.5). נושא חדש ששומר בתיק צריך להתווסף גם לרשימת המודולים ב-`admin_set_license`
- [ ] **אישור משתמש לא נותן מודולים**: אישור בעמוד הניהול פותח רישיון לשנה בלי אף מודול, ואין עוד מסך לבחירת מודולים (`admin_set_license` נקראת רק מ-SQL)
- [x] יש כבר שני מנהלים מאושרים במסד

## היסטוריה (עד 15.12.2026, 16:50)

בוצע:
- [x] האתר באוויר: https://salul-il.github.io/ (ארגון salul-il; עד 12.2026 היה cnet-work)
- [x] פרויקט Supabase (פרנקפורט), `schema.sql` הורץ בהצלחה
- [x] `config.js` מחובר לפרויקט
- [x] עיצוב מקצועי חדש וטופס הצטרפות מורחב (שם פרטי/משפחה, ארגון, תפקיד, נייד)
- [x] `add-org-fields.sql` הורץ בהצלחה
- [x] שלב 3.4: ‏URL Configuration ‏(Site URL ו-Redirect URL)
- [x] שלב 4: ‏Brevo – חשבון (תוכנית Free, 2FA ב-SMS), שולח מאומת, מפתח SMTP ומפתח API בשם סלול (בלי תוקף; ה-API מוגבל ל-Transactional email), Custom SMTP ב-Supabase (Sender name: סלול), 30 מיילים בשעה, שלוש התבניות בעברית עם נושא „… במערכת סלול”
- [x] keepalive.yml משתמש במפתחות Brevo בתחילת כל חודש, כדי שלא יפוגו אחרי 90 יום בלי שימוש
- [x] שלב 5: הגדרות אבטחה (סיסמה 8+ אותיות וספרות (האתר דורש גם סימן, וממנהל 12 תווים), קוד בתוקף 10 דק', Confirm email, Secure password change, TOTP מופעל)
- [x] שלב 8: הרצה ראשונה של המשימה ששומרת על Supabase פעיל (9.12.2026, Supabase ענה "ok")
- [x] שלב 8.4: ארבעת הסודות של Brevo ב-GitHub (`BREVO_SMTP_LOGIN`, `BREVO_SMTP_KEY`, `BREVO_API_KEY`, `NOTIFY_EMAIL`). הרצה #5 (15.12.2026): „SMTP key works.” ו-„API key works.”
- [x] חשבון Google נפרד לסלול: `salulpost@gmail.com`. הוא Owner בפרויקט Google Cloud, השולח ב-Brevo וב-Custom SMTP של Supabase, ו-`NOTIFY_EMAIL` ב-GitHub
- [x] שלב 6 (כניסה עם Google): פרויקט Google Cloud ‏Salul (`salul-517811`), OAuth client ‏Salul web, הספק Google מופעל ב-Supabase, `googleEnabled: true` ב-`config.js`. ה-Client ID וה-secret שמורים במנהל הסיסמאות של Chrome
- [x] דף מדיניות פרטיות: https://salul-il.github.io/privacy.html (יצירת קשר: salulpost@gmail.com)
- [x] האפליקציה ב-Google פורסמה (Audience: In production). User support email ו-Developer contact: ‏salulpost@gmail.com
- [x] Google Search Console: הבעלות על https://salul-il.github.io/ אומתה עם הקובץ `google3487139e01c28d9b.html`. **אסור למחוק את הקובץ**
- [x] שלב 9: ‏salulpost@gmail.com נרשם עם Google, הוא המנהל (`make-admin.sql`), `notify-setup.sql` הורץ (שולח salulpost), אימות דו-שלבי הופעל (Google Authenticator), עמוד הניהול נטען
- [x] תיקון: כלל האימות הדו-שלבי ב-`schema.sql` קרא ישירות מ-`auth.mfa_factors` וחסם כל טעינת נתונים. הוחלף בפונקציה `public.mfa_ok()` (גם במסד החי). ב-`app.js` התפריט עובד גם אם הטעינה נכשלת
- [x] שלב 11 (חלק): בקשת הצטרפות לניסיון מ-misrad456@gmail.com (15.12.2026). מייל ההתראה הגיע ל-salulpost לדואר הנכנס (לא לספאם) עם כל השדות, והבקשה אושרה בעמוד הניהול
- [x] Brevo: ‏Anonymous email tracking = Yes. אי אפשר לכבות לגמרי את מעקב הקליקים (רק ב-Enterprise), ולכן הקישורים במיילים עוברים דרך `sendibt3.com`
- [x] הנוסח „למערכת סלול” ב-`schema.sql` (נושא וכותרת מייל ההתראה) וב-`SETUP.md` (תבנית Confirm signup)
- [x] Supabase (אחרי התחזוקה, 15.12.2026): תבנית Confirm signup עם „ברוכים הבאים למערכת סלול”, והפונקציה `notify_admin_new_request` במסד החי עם „בקשת הצטרפות חדשה למערכת סלול” (נושא וכותרת)

נשאר:
- [x] גם בתבניות קוד הכניסה ואיפוס הסיסמה (ב-Supabase וב-SETUP.md) כתוב „מערכת סלול”
- [ ] **16.12.2026 אחרי 15:30**: אימות המיתוג ב-Google. ‏Google Auth Platform → Branding → View issues → I have fixed the issues → Proceed. הניסיון הראשון (15.12) נכשל כי הבעלות על האתר אומתה רק באותו יום. עד שהאימות יעבור, במסך הכניסה של Google מופיע `eqobahftwykbnggteyvx.supabase.co` במקום Salul
- [ ] מנהל שני: ‏misrad456@gmail.com. גם גיבוי אם הטלפון עם אפליקציית האימות ילך לאיבוד. לפי ההחלטה מ-23.12.2026 שני המנהלים מקבלים התראה במייל. לכן **לא מריצים כרגע** את `supabase/notify-selected-admins.sql`. הוא שמור למקרה שירצו לצמצם בהמשך (M-088)
- [x] השם מוסדית בקוד: `MOSDIT_CONFIG`, ‏`MosditAuth`/`MosditAdmin`/`MosditAccount`/`MosditApp`, שם האימות באפליקציה (Mosdit), מייל הבדיקה החודשי, SETUP.md (20.12.2026)
- [ ] שמות הסודות `cnet_*` בכספת של Supabase: להחליף ל-`mosdit_*` **רק יחד** עם כל הפונקציות שקוראות אותם (`notify_admin_new_request`, `send_license_reminders`), אחרת המיילים נעצרים
- [ ] מי שנכנס לראשונה עם Google ימלא את פרטי בקשת ההצטרפות (ארגון, תפקיד, נייד והסיבה לבקשה) לפני שהבקשה מגיעה למנהל. כרגע מגיעים ממנו רק השם והמייל מ-Google
- [ ] דומיין משלנו (בעתיד, אם יהיה צורך): יפתור את אזהרת Brevo על כתובת Gmail כשולח
- [ ] אפשר למחוק את השולח הישן (misrad456) ב-Brevo
- [ ] שלב 7: ‏Cloudflare Turnstile
- [ ] שלב 11: בדיקות
- [x] קטגוריות ומסך לכל קטגוריה; כל החישובים נכנסו למערכת כתבניות ריקות, בלי נתונים של מוסד מסוים (ענף `calcs-templates`, 19.12.2026)
- [ ] חישוב תל"ן (מהגיליון של תשפ"ב) עדיין לא במערכת
- [ ] בדיקת איתנות פיננסית: החישוב ירוץ בשרת (Supabase) ולא בקוד האתר, כי המאגר והאתר ציבוריים. מוסד יראה רק ניקוד, רמה וסיכומים
