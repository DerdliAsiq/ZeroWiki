-- Admin onayı kaldırıldı: bekleyen ve e-postası kod beklemeyen hesaplar açılır.
UPDATE users SET status = 'active'
WHERE status = 'pending' AND NOT EXISTS (SELECT 1 FROM email_codes c WHERE c.user_id = users.id);
