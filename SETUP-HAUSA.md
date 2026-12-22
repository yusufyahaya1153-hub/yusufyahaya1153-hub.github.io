# YUSUF83 Ads — Matakin Database

An shirya Supabase database don profiles, categories, tallace-tallace da amincewar Admin.

## Abin da aka tanada
- Teburin profiles da categories.
- Teburin ads da ad_images.
- Categories guda 10.
- Sabon mai rajista yana samun profile ta atomatik.
- Sabon talla yana shiga matsayin pending.
- Jama'a suna ganin tallan da Admin ya amince da shi kawai.
- An kunna Row Level Security (RLS) da manufofin tsaro.

## Ƙirƙirar Supabase project
1. Buɗe https://supabase.com/ ka yi rajista ko ka shiga.
2. Ƙirƙiri project mai suna YUSUF83 Ads.
3. Ka zaɓi database password mai ƙarfi, ka adana shi a sirri.
4. Bayan project ya gama, buɗe SQL Editor.
5. Buɗe fayil ɗin supabase/schema.sql daga GitHub, ka kwafe duk abin da ke ciki.
6. Manna shi a SQL Editor sannan ka danna Run.
7. Je zuwa Project Settings → API ko API Keys. Za mu buƙaci Project URL da publishable/anon key domin haɗa website.

## Muhimmin tsaro
- Kada ka tura database password, service_role key, ko secret key a nan ko a GitHub.
- Publishable/anon key kawai ake amfani da shi a browser tare da RLS.
- Kada a ba kowa matsayin Admin ta hanyar rajista.
- Har sai an haɗa Supabase credentials, babu ainihin rajista ko ajiyar talla a database.

## Mataki na gaba
Bayan an ƙirƙiri project, za mu haɗa sign-up/login, profile, posting na talla da Admin approval, sannan mu tsara hotunan tallace-tallace cikin tsaro.


## Haɗa website da Supabase
1. A Supabase, buɗe **Project Settings → API** ko **API Keys**.
2. Kwafi **Project URL** da **Publishable key** (ko legacy anon/public key).
3. A GitHub, buɗe fayil ɗin `supabase-config.js`.
4. Sauya `YOUR_SUPABASE_PROJECT_URL` da Project URL.
5. Sauya `YOUR_SUPABASE_PUBLISHABLE_OR_ANON_KEY` da Publishable/anon key.
6. Ajiye canjin. Kada ka saka secret ko service_role key.

## Abubuwan da aka haɗa a code yanzu
- Email/password registration da login ta Supabase Auth.
- Sabon account yana buƙatar tabbatar da email idan an kunna email confirmation.
- Post an Ad yana buƙatar mai amfani ya shiga.
- Tallace-tallace ana tura su database a matsayin pending domin Admin ya duba.
- Homepage tana neman tallace-tallacen da aka amince da su kawai.

**Lura:** Har sai an saka Project URL da Publishable key, haɗin Supabase ba zai fara aiki ba. Admin dashboard, hotuna, OTP na waya da biyan kuɗi har yanzu matakai ne na gaba.
