# RSS Feed Uygulamasi

Bu uygulama birden fazla RSS/Atom kaynagindaki haberleri toplar, yayin zamanina gore siralar ve tek bir feed olarak gosterir. Flask tabanli oldugu icin hem localhost'ta hem de Render gibi hafif platformlarda kolayca calisir.

## Ozellikler

- Her satira bir RSS linki ekleyerek coklu kaynak destegi
- Haberleri en yeniden eskiye tek akista siralama
- Kaynak adini, zamani, basligi ve aciklamayi kart yapisinda gosterme
- RSS listesini tarayicida `localStorage` ile hatirlama
- Flask tabanli hafif backend
- Render ve benzeri platformlara uygun deploy yapisi

## Calistirma

```bash
python -m venv .venv
.venv\Scripts\activate
pip install -r requirements.txt
python app.py
```

Ardindan tarayicida `http://127.0.0.1:8000` adresini ac.

Varsayilan ornek kaynak:

- `https://12punto.com.tr/rss`

## Notlar

- Sunucu RSS/Atom XML dosyalarini backend tarafinda ceker; bu sayede tarayici tarafindaki CORS kisitlarina takilmazsin.
- Tarih bilgisi olmayan icerikler listenin sonuna dusurulur.
- Bazi siteler bot korumasi veya gecici hata nedeniyle feed istegini reddedebilir; bu durumda arayuzde hata bilgisi gosterilir.

## Render ile canliya alma

1. Bu projeyi GitHub'a push et.
2. Render uzerinde `New + > Web Service` sec.
3. GitHub reposunu bagla.
4. Build command olarak `pip install -r requirements.txt`, start command olarak `gunicorn app:app` kullan.
5. Deploy tamamlandiginda Render sana bir canli URL verecektir.
