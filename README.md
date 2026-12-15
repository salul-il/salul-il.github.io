# סלול (Salul)

מרחב עבודה לחישובים לפי נושאים, עם דשבורד, מערכת כניסה (מייל וסיסמה, קוד למייל, Google), אימות דו-שלבי, ואישור מנהל לכל משתמש חדש.

הוראות ההקמה: [SETUP.md](SETUP.md).

| קובץ | תפקיד |
|---|---|
| `index.html` | מבנה הדף ומסך הכניסה |
| `config.js` | כתובת ומפתח של Supabase |
| `assets/app.js` | הדשבורד, הנושאים והמחשבונים |
| `assets/auth.js` | כניסה, הרשמה, אימות דו-שלבי, עמוד החשבון |
| `assets/admin.js` | עמוד הניהול: אישור משתמשים וצפייה בנתונים |
| `assets/backend.js` | הקובץ היחיד שמדבר עם Supabase |
| `assets/expr.js` | חישוב בטוח של נוסחאות בנושאים מותאמים |
| `supabase/schema.sql` | טבלאות, כללי האבטחה ופונקציות הניהול |
| `supabase/make-admin.sql` | הופך אותך למנהל (מריצים פעם אחת) |
| `supabase/notify-setup.sql` | מפעיל התראה במייל על בקשת הצטרפות חדשה |
| `.github/workflows/keepalive.yml` | שומר על פרויקט ה-Supabase פעיל |

## איפה עצרנו (15.12.2026)

בוצע:
- [x] האתר באוויר: https://salul-il.github.io/ (ארגון salul-il; עד 12.2026 היה cnet-work)
- [x] פרויקט Supabase (פרנקפורט), `schema.sql` הורץ בהצלחה
- [x] `config.js` מחובר לפרויקט
- [x] עיצוב מקצועי חדש וטופס הצטרפות מורחב (שם פרטי/משפחה, ארגון, תפקיד, נייד)
- [x] `add-org-fields.sql` הורץ בהצלחה
- [x] שלב 3.4: ‏URL Configuration ‏(Site URL ו-Redirect URL)
- [x] שלב 4: ‏Brevo – חשבון (תוכנית Free, 2FA ב-SMS), שולח מאומת, מפתח SMTP ומפתח API בשם סלול (בלי תוקף; ה-API מוגבל ל-Transactional email), Custom SMTP ב-Supabase (Sender name: סלול), 30 מיילים בשעה, שלוש התבניות בעברית עם נושא „… במערכת סלול”
- [x] keepalive.yml משתמש במפתחות Brevo בתחילת כל חודש, כדי שלא יפוגו אחרי 90 יום בלי שימוש
- [x] שלב 5: הגדרות אבטחה (סיסמה 8+ אותיות וספרות, קוד בתוקף 10 דק', Confirm email, Secure password change, TOTP מופעל)
- [x] שלב 8.4: ארבעת הסודות של Brevo ב-GitHub (`BREVO_SMTP_LOGIN`, `BREVO_SMTP_KEY`, `BREVO_API_KEY`, `NOTIFY_EMAIL`). הרצה ידנית #4 (15.12.2026): „SMTP key works.” ו-„API key works.”, המייל החודשי הגיע, ובשני המפתחות ב-Brevo מופיע Last used on: 15.12.2026
- [x] שלב 6.1–6.3: פרויקט Google Cloud בשם Salul (`salul-517811`); מסך ההסכמה (External, שם Salul, דף הבית ו-Authorized domain ‏`salul-il.github.io`); OAuth client ‏Salul web (Web application, origin ‏`https://salul-il.github.io`, redirect ל-`/auth/v1/callback` של Supabase). ה-Client ID וה-Client secret שמורים במנהל הסיסמאות של Chrome

נשאר (לפי SETUP.md):
- [ ] **הבא בתור** – שלב 6.4: ב-Supabase, ‏Authentication → Sign In / Providers → Google: להפעיל ולהדביק את ה-Client ID וה-Client secret; ואז `googleEnabled: true` ב-`config.js`
- [ ] Publish app ב-Google (Audience): ממתין לדף מדיניות פרטיות (`privacy.html`, טיוטה מוכנה) עם כתובת ליצירת קשר. עד אז רק Test users יכולים להיכנס עם Google
- [ ] חשבון Google או דומיין נפרד לסלול, כדי שהמיילים (פרטיות, שולח Brevo, התראות) לא יגיעו לתיבה הפרטית. דומיין גם יפתור את אזהרת Brevo על כתובת Gmail כשולח
- [ ] אחרי שלב 6: מי שנכנס לראשונה עם Google ימלא את פרטי בקשת ההצטרפות (ארגון, תפקיד, נייד והסיבה לבקשה) לפני שהבקשה מגיעה למנהל. כרגע מגיעים ממנו רק השם והמייל מ-Google
- [ ] שלב 7: ‏Cloudflare Turnstile
- [x] שם המערכת הוחלף לסלול (Salul) והכתובת ל-salul-il.github.io: באתר, במאגר, ב-Supabase (URL Configuration, שם הפרויקט והארגון) ובמייל ההתראה
- [x] שלב 8: הרצה ראשונה של המשימה ששומרת על Supabase פעיל (9.12.2026, Supabase ענה "ok")
- [ ] שלב 9: הרשמה שלי, `make-admin.sql`, ‏`notify-setup.sql`, אימות דו-שלבי
- [ ] שלב 11: בדיקות
- [ ] להוסיף נושאים וחישובים נוספים
