JEENI 2 - CHROME EXTENSION (client panel)  v1.4.3

INSTALL (Chrome)
1. ZIP ko kisi folder mein Extract karein. Folder mein manifest.json nazar aani chahiye.
2. Chrome mein chrome://extensions kholein, upar right mein "Developer mode" ON karein.
3. "Load unpacked" dabayein aur extract kiya hua folder chunein.
4. Puzzle icon se "Jeeni 2" ko pin karein. Icon dabane par side panel khulta hai.
5. Email aur secret key daal kar Log in karein.
6. Settings > "Create my Google Sheet" dabayein. Aap ki apni Google Drive mein nayi Sheet ban jaati hai.

NAYA IN v1.4.0  (Google Sheet ki ab zaroorat nahi: sab kuch extension ke andar)
- "Backlink Sites" workspace: har page ke liye plan ke mutabiq TABS (All + har allowed type: Profile, Directory, Bookmark, Guest post ...).
  Jo type plan mein nahi, wo lock (grey) dikhta hai. Jis type ke tab mein websites likhein, wo usi type ke liye jaati hain.
- Har site ke saath uska Status, Note aur BANA HUA LIVE LINK dikhta hai (copy button ke saath). Filter: All / Pending / Live / Failed + search.
- Plan ki site-limit ka meter ("4 of 50 slots used"). Limit bhar jaye to "Free space: remove completed" se purani sites hata kar naye daal sakte hain.
- Remove: ek, selected, completed ya failed. Hata di gayi sites "Removed" list mein live links ke saath mehfooz rehti hain (Put back / CSV export).
  Live backlinks live hi rehte hain. Running site remove nahi hoti.
- Har tab se seedha "Run <type>" (test mode ya live, plan ke mutabiq).
- Google Sheet ab OPTIONAL backup hai: Client ID na ho to uska card dikhta hi nahi.
- IMPORTANT: asli "slot khali" hone ke liye Bridge mein /v1/sites_remove route chahiye (OWNER KIT mein BRIDGE-REMOVE-ROUTE.txt). Jab tak wo nahi,
  Remove sirf list se chhupata hai aur panel saaf likhta hai ki slot khali nahi hua.

v1.3.1 mein tha
- Sheet ab PLAN ke mutabiq banti hai: har page ka main tab + plan mein allowed har backlink type ka alag tab
  ("Web - <page> | profile", "| guest post" ...). Type tab mein sirf usi type ki sites aati hain.
- Owner plan badle to Sheet khud update hoti hai: naye type ke tabs ban jaate hain, hat gaye type ke tabs HIDE ho jaate hain
  (delete kuch nahi hota), limit se zyada rows grey ho jaati hain. "How to use" tab bhi milta hai.
- Login ke foran baad Google Sheet khud ban jaati hai (ek baar Google ki sign-in window aati hai).

v1.3.0 mein tha
- Apni Google Sheet: ek click se client ki apni Drive mein ban jaati hai (Apps Script, copy ya share ki zaroorat nahi).
  Har page ka alag tab, "Live Links" tab aur "Summary" tab. Column A mein website likhein, Status/Note/Live links khud aate hain.
  Chrome khula ho to har 2 minute auto-sync. Sirf wahi file extension dekh sakta hai jo usne khud banayi (drive.file scope).
- Bridge ka address badle to extension update ki zaroorat nahi (signed remote config, owner ke liye OWNER-SETUP.txt dekhein).
- Right-click "Add to Jeeni 2": ab submenu mein page chunna padta hai, site galat page mein nahi jaati.
- Bridge ke purane Roman-Urdu notes ab English mein dikhte hain.
- Owner ka message (maintenance / update zaroori) panel ke banner mein dikhta hai.

SECURITY
- Extension mein koi owner key ya secret nahi. Client apna email aur key khud daalta hai.
- Har request par Bridge email + key check karta hai. Plan ki limits Bridge lagata hai.
- Remote address sirf tab maana jaata hai jab file par owner ki digital signature sahi ho.
- "Remember me" OFF ho to key browser band hone par chali jaati hai. Ye encrypted vault nahi hai.
- Owner key se login block hai.

UPDATE KAISE KAREIN
Purana folder replace karein, chrome://extensions mein Reload dabayein. Naye permission (identity) Chrome khud mangega.
