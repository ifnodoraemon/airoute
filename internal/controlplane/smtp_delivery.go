package controlplane

import (
	"crypto/rand"
	"crypto/tls"
	"encoding/hex"
	"fmt"
	"mime"
	"net"
	"net/smtp"
	"strings"
	"time"
)

func isLoopbackSMTPHost(host string) bool {
	h := strings.ToLower(strings.TrimSpace(host))
	return h == "localhost" || h == "127.0.0.1" || h == "::1"
}

func smtpMessageID(from string) string {
	domain := "airoute.local"
	if _, d, ok := strings.Cut(from, "@"); ok && d != "" && !strings.ContainsAny(d, "<>\r\n ") {
		domain = d
	}
	var raw [12]byte
	_, _ = rand.Read(raw[:])
	return fmt.Sprintf("<%s@%s>", hex.EncodeToString(raw[:]), domain)
}

func formatVerificationHeaders(smtpFrom, targetEmail, subject string) string {
	encodedSubject := mime.BEncoding.Encode("UTF-8", subject)
	date := time.Now().UTC().Format(time.RFC1123Z)
	msgID := smtpMessageID(smtpFrom)
	return fmt.Sprintf(
		"From: %s\r\nTo: %s\r\nSubject: %s\r\nDate: %s\r\nMessage-ID: %s\r\nMIME-Version: 1.0\r\nContent-Type: text/html; charset=UTF-8\r\n\r\n",
		smtpFrom, targetEmail, encodedSubject, date, msgID,
	)
}

// deliverSMTPMessage enforces TLS for non-loopback relays: port 465 uses
// implicit TLS (RFC 8314), and port 587/others require STARTTLS before sending
// auth or message data to prevent cleartext StripTLS downgrades.
func deliverSMTPMessage(host, port string, auth smtp.Auth, from, to string, msg []byte) error {
	addr := net.JoinHostPort(host, port)
	tlsCfg := &tls.Config{ServerName: host, MinVersion: tls.VersionTLS12}
	dialer := &net.Dialer{Timeout: 10 * time.Second}

	client, err := openSMTPClient(addr, host, port, dialer, tlsCfg)
	if err != nil {
		return err
	}
	defer client.Close()

	if auth != nil {
		if err := client.Auth(auth); err != nil {
			return err
		}
	}
	if err := client.Mail(from); err != nil {
		return err
	}
	if err := client.Rcpt(to); err != nil {
		return err
	}
	w, err := client.Data()
	if err != nil {
		return err
	}
	if _, err := w.Write(msg); err != nil {
		_ = w.Close()
		return err
	}
	if err := w.Close(); err != nil {
		return err
	}
	return client.Quit()
}

func openSMTPClient(addr, host, port string, dialer *net.Dialer, tlsCfg *tls.Config) (*smtp.Client, error) {
	if port == "465" {
		conn, err := tls.DialWithDialer(dialer, "tcp", addr, tlsCfg)
		if err != nil {
			return nil, err
		}
		client, err := smtp.NewClient(conn, host)
		if err != nil {
			_ = conn.Close()
			return nil, err
		}
		return client, nil
	}
	conn, err := dialer.Dial("tcp", addr)
	if err != nil {
		return nil, err
	}
	client, err := smtp.NewClient(conn, host)
	if err != nil {
		_ = conn.Close()
		return nil, err
	}
	if ok, _ := client.Extension("STARTTLS"); ok {
		if err := client.StartTLS(tlsCfg); err != nil {
			_ = client.Close()
			return nil, err
		}
		return client, nil
	}
	if !isLoopbackSMTPHost(host) {
		_ = client.Close()
		return nil, fmt.Errorf("SMTP relay %s does not support required STARTTLS", host)
	}
	return client, nil
}
