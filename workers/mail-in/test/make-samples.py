"""Made-up messages for the tests: python3 make-samples.py <dir> [circular.pdf]. No real person, institution or address."""
import sys, os
from email.message import EmailMessage
from email.mime.text import MIMEText
from email import policy
out = sys.argv[1]; os.makedirs(out, exist_ok=True)
AR = 'mx.cloudflare.net; spf=pass smtp.mailfrom=office@school.example; dkim=pass header.d=school.example; dmarc=pass header.from=school.example'
def save(name, m, ar=AR):
    b = m.as_bytes(policy=policy.SMTP)
    open(f'{out}/{name}.eml', 'wb').write((f'Authentication-Results: {ar}\r\n'.encode() if ar else b'') + b)
def msg(subject, text, frm='משרד <office@school.example>', html=None, mid='<1@school.example>', charset='utf-8'):
    m = EmailMessage(); m['From'] = frm; m['To'] = 'inbox+0123456789abcdef0123@mail.example'; m['Subject'] = subject
    m['Date'] = 'Thu, 24 Dec 2026 09:00:00 +0200'; m['Message-ID'] = mid; m.set_content(text, charset=charset)
    if html: m.add_alternative(html, subtype='html')
    return m
FWD = '---------- Forwarded message ---------\nמאת: פיקוח <pikuach@ministry.example>\nתאריך: יום ד׳, 23 בדצמ׳ 2026\n\n'
save('forwarded', msg('Fwd: דרישה להשלמת מסמכים, סמל מוסד 123456', FWD + 'שלום רב,\nבהמשך לביקורת מיום 1/12/2026, יש להעביר את אישור הבטיחות עד ליום ה׳, 14.1.2027.\n' + 'פירוט נוסף שאינו קשור למועד. ' * 8 + '\nבברכה'))
save('windows1255', msg('עדכון מצבת', 'נבקשכם לדווח תוך 14 ימי עבודה.', charset='windows-1255', mid='<2@school.example>'))
save('html-only', (lambda m: (m.set_content('<html><head><style>p{color:red}</style></head><body><p>מועד אחרון להגשה:&nbsp;<b>31/01/2027</b></p><script>1/2/2027</script></body></html>', subtype='html'), m)[1])(msg('הגשת בקשה', 'x', mid='<3@school.example>')))
if len(sys.argv) > 2:
    m = msg('חוזר חדש', 'מצורף חוזר לטיפולכם.', mid='<4@school.example>')
    m.add_attachment(open(sys.argv[2], 'rb').read(), maintype='application', subtype='pdf', filename='חוזר לדוגמה.pdf')
    m.add_attachment(b'PK\x03\x04 not a real file', maintype='application', subtype='vnd.openxmlformats-officedocument.wordprocessingml.document', filename='טופס.docx'); save('with-pdf', m)
save('no-auth', msg('בלי אימות', 'עד 1/2/2027'), None)
save('auth-failed', msg('זיוף', 'עד 1/2/2027'), 'mx.cloudflare.net; spf=pass smtp.mailfrom=x@evil.example; dkim=none; dmarc=fail header.from=school.example')
save('auth-other-domain', msg('זיוף', 'עד 1/2/2027'), 'mx.cloudflare.net; spf=pass smtp.mailfrom=x@evil.example; dkim=pass header.d=evil.example; dmarc=none')
save('auth-added-by-sender', msg('זיוף', 'עד 1/2/2027'), 'mx.evil.example; dmarc=pass\r\nAuthentication-Results: ' + AR)
save('gmail-confirm', msg('(#1) Gmail Forwarding Confirmation - Receive Mail from someone@gmail.com', 'someone@gmail.com has requested to forward mail.\nhttps://mail-settings.google.com/mail/vf-%5BANGjdJ%5D-abc\nIf you did not, ignore.', frm='Gmail Team <forwarding-noreply@google.com>', mid='<5@google.com>'),
     'mx.cloudflare.net; dkim=pass header.d=google.com; dmarc=pass header.from=google.com; spf=pass smtp.mailfrom=forwarding-noreply@google.com')
