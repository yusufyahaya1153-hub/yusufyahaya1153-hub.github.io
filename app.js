(function () {
  "use strict";
  const $ = id => document.getElementById(id);
  const categories = [
    ["Jobs","💼"],["Electronics","📱"],["Vehicles","🚗"],["Real Estate","🏠"],
    ["Services","🛠️"],["Fashion","👕"],["Education","🎓"],["Business","📈"],
    ["Community","🤝"],["For Sale","🛍️"]
  ];
  const sampleAds = [
    {title:"Smartphone in excellent condition",category:"Electronics",price:"₦185,000",place:"Kano, Nigeria",icon:"📱",featured:true},
    {title:"Sales assistant — full-time",category:"Jobs",price:"Price negotiable",place:"Abuja, Nigeria",icon:"💼"},
    {title:"Clean family car for sale",category:"Vehicles",price:"₦8,500,000",place:"Lagos, Nigeria",icon:"🚙",featured:true},
    {title:"Modern two-bedroom apartment",category:"Real Estate",price:"₦2,400,000 / year",place:"Kano, Nigeria",icon:"🏡"},
    {title:"Professional graphic design",category:"Services",price:"From ₦15,000",place:"Worldwide",icon:"🎨"},
    {title:"Online mathematics lessons",category:"Education",price:"Contact for price",place:"Online",icon:"📚"}
  ];
  let ads = sampleAds.slice(), filter = "All", user = null, signup = false, client = null;
  const toast = message => {
    const el=$("toast"); if(!el) { alert(message); return; }
    el.textContent=message; el.classList.add("show");
    clearTimeout(window.y83ToastTimer);
    window.y83ToastTimer=setTimeout(()=>el.classList.remove("show"),5000);
  };
  const errorBox = message => { const el=$("debugNotice"); if(el){el.hidden=false;el.textContent=message;} };
  const esc = value => String(value ?? "").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
  function renderCategories(){
    $("categoryGrid").innerHTML=categories.map(([name,icon])=>'<button type="button" class="category-card" data-category="'+name+'"><span class="category-icon">'+icon+'</span><strong>'+name+'</strong><small>Explore listings →</small></button>').join("");
  }
  function renderAds(){
    const term=$("searchInput").value.trim().toLowerCase(), country=$("countrySelect").value.toLowerCase();
    const shown=ads.filter(ad=>(filter==="All"||(filter==="Featured"?ad.featured:ad.category===filter))&&(!term||(ad.title+" "+ad.category+" "+ad.place).toLowerCase().includes(term))&&(!country||ad.place.toLowerCase().includes(country)));
    $("listingGrid").innerHTML=shown.map(ad=>'<article class="listing-card"><div class="listing-art"><span>'+esc(ad.icon||"📦")+'</span>'+(ad.featured?'<span class="badge">✦ FEATURED</span>':"")+'</div><div class="listing-body"><h3>'+esc(ad.title)+'</h3><div class="price">'+esc(ad.price||"Price on request")+'</div><div class="listing-meta"><span>⌖ '+esc(ad.place||"Worldwide")+'</span><span>'+esc(ad.category)+'</span></div></div></article>').join("");
    $("emptyState").hidden=shown.length>0;
    $("resultCount").textContent=shown.length+" advertisement"+(shown.length===1?"":"s");
  }
  function setFilter(value){
    filter=value;
    document.querySelectorAll(".filter-chip").forEach(b=>b.classList.toggle("active",b.dataset.filter===value));
    renderAds();
  }
  function loadSupabase(){
    if(client) return Promise.resolve(client);
    const cfg=window.YUSUF83_SUPABASE||{};
    if(!cfg.url||!cfg.anonKey) return Promise.reject(new Error("Supabase URL or publishable key is missing in supabase-config.js."));
    if(window.supabase?.createClient){client=window.supabase.createClient(cfg.url,cfg.anonKey);return Promise.resolve(client);}
    return new Promise((resolve,reject)=>{
      const script=document.createElement("script");
      script.src="https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2";
      script.onload=()=>{try{if(!window.supabase?.createClient) throw new Error("Supabase library could not start.");client=window.supabase.createClient(cfg.url,cfg.anonKey);resolve(client);}catch(e){reject(e);}};
      script.onerror=()=>reject(new Error("Could not load Supabase library. Check internet connection and try again."));
      document.head.appendChild(script);
    });
  }
  async function loadAds(){
    try{
      const db=await loadSupabase();
      const {data,error}=await db.from("ads").select("id,title,price,currency,country,city,categories(name)").eq("status","approved").order("created_at",{ascending:false}).limit(60);
      if(error) throw error;
      if(data?.length) ads=data.map(a=>({title:a.title,category:a.categories?.name||"For Sale",price:a.price==null?"Price on request":new Intl.NumberFormat("en",{style:"currency",currency:a.currency||"NGN",maximumFractionDigits:0}).format(a.price),place:[a.city,a.country].filter(Boolean).join(", ")||"Worldwide",icon:categories.find(c=>c[0]===(a.categories?.name||""))?.[1]||"📦"}));
      renderAds();
    }catch(e){console.warn("Ads database:",e);ads=sampleAds.slice();renderAds();}
  }
  function updateUser(){ $("loginBtn").textContent=user?"Log out":"Log in / Register"; }
  async function openAuth(){
    if(user){try{const db=await loadSupabase();await db.auth.signOut();user=null;updateUser();toast("You have logged out.");}catch(e){toast(e.message);}return;}
    signup=false; $("authTitle").textContent="Log in"; $("authSubmit").textContent="Log in"; $("authToggle").textContent="Create a new account"; $("nameField").hidden=true;
    $("loginDialog").showModal();
  }
  $("categoryGrid").addEventListener("click",e=>{const b=e.target.closest("[data-category]");if(b){setFilter(b.dataset.category);$("latest").scrollIntoView({behavior:"smooth"});}});
  document.querySelectorAll(".filter-chip").forEach(b=>b.addEventListener("click",()=>setFilter(b.dataset.filter)));
  $("searchBtn").addEventListener("click",renderAds);$("searchInput").addEventListener("input",renderAds);$("countrySelect").addEventListener("change",renderAds);
  $("loginBtn").addEventListener("click",openAuth);
  $("closeLogin").addEventListener("click",()=>$("loginDialog").close());
  $("authToggle").addEventListener("click",()=>{signup=!signup;$("authTitle").textContent=signup?"Create account":"Log in";$("authSubmit").textContent=signup?"Create account":"Log in";$("authToggle").textContent=signup?"I already have an account":"Create a new account";$("nameField").hidden=!signup;});
  $("authForm").addEventListener("submit",async e=>{
    e.preventDefault();const button=$("authSubmit");button.disabled=true;button.textContent="Please wait…";
    try{
      const db=await loadSupabase(), fd=new FormData(e.currentTarget), phone=String(fd.get("phone")||"").trim().replace(/[\s()-]/g,""), password=String(fd.get("password")||"");
      if(!/^\+[1-9]\d{7,14}$/.test(phone)) throw new Error("Enter your phone number with country code, e.g. +2348012345678.");
      const result=signup?await db.auth.signUp({phone,password,options:{data:{display_name:String(fd.get("display_name")||""),phone}}}):await db.auth.signInWithPassword({phone,password});
      if(result.error) throw result.error;
      if(signup&&!result.data.session){$("loginDialog").close();toast("Account created, but phone confirmation is enabled. Ask the project owner to turn off Confirm phone in Supabase Auth, or complete phone verification.");}
      else{user=result.data.user;updateUser();$("loginDialog").close();toast(signup?"Account created successfully.":"You are logged in.");}
    }catch(err){toast(err.message||"Login failed. Please try again.");}
    finally{button.disabled=false;button.textContent=signup?"Create account":"Log in";}
  });
  function openPost(){
    $("postDialog").showModal();
    if(!user){$("postDialog").close();toast("Please log in before posting an advertisement.");$("loginDialog").showModal();}
  }
  $("postTopBtn").addEventListener("click",openPost);$("postBottomBtn").addEventListener("click",openPost);
  $("closeDialog").addEventListener("click",()=>$("postDialog").close());
  $("adForm").addEventListener("submit",async e=>{
    e.preventDefault();const button=e.submitter;button.disabled=true;button.textContent="Submitting…";
    try{
      const db=await loadSupabase();if(!user){const {data}=await db.auth.getUser();user=data.user;}
      if(!user) throw new Error("Please log in before posting.");
      const fd=new FormData(e.currentTarget), categoryName=String(fd.get("category")), raw=String(fd.get("price")||"").trim(), price=raw?Number(raw):null;
      if(raw&&(!Number.isFinite(price)||price<0)) throw new Error("Enter a valid price.");
      const {data:cat,error:catError}=await db.from("categories").select("id").eq("name",categoryName).single();if(catError)throw catError;
      const {error}=await db.from("ads").insert({user_id:user.id,category_id:cat.id,title:String(fd.get("title")),description:String(fd.get("description")),price,currency:String(fd.get("currency")||"NGN").split(" ")[0],country:String(fd.get("country")||"")||null,status:"pending",promotion:"free"});
      if(error)throw error;
      $("postDialog").close();e.currentTarget.reset();toast("Your ad has been submitted for admin review.");
    }catch(err){toast(err.message||"Could not submit your ad.");}
    finally{button.disabled=false;button.textContent="Submit advertisement";}
  });
  $("year").textContent=new Date().getFullYear();
  renderCategories();renderAds();updateUser();
  // Restore an existing signed-in session without blocking the page UI.
  loadSupabase().then(async db=>{
    const {data}=await db.auth.getSession();user=data?.session?.user||null;updateUser();
    db.auth.onAuthStateChange((_event,session)=>{user=session?.user||null;updateUser();});
    await loadAds();
  }).catch(err=>{console.info("Supabase not ready; demo listings remain visible.",err.message);});
  window.Y83_APP_READY=true;
  window.addEventListener("error",e=>errorBox("Website error: "+e.message));
  window.addEventListener("unhandledrejection",e=>errorBox("Website error: "+(e.reason?.message||String(e.reason))));
})();