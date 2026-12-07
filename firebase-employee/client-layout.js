(() => {
 const root=document.documentElement,n=navigator,ua=n.userAgent||"";
 const mode=query=>typeof matchMedia==="function"&&matchMedia(query).matches;
 const standalone=n.standalone===true||mode("(display-mode: standalone)")||
  mode("(display-mode: minimal-ui)")||mode("(display-mode: fullscreen)");
 const platform=n.userAgentData?.platform||n.platform||"";
 const android=/Android/i.test(ua)||/^Android$/i.test(platform);
 const ios=/iPhone|iPad|iPod/i.test(ua)||(n.platform==="MacIntel"&&n.maxTouchPoints>1);
 // Chromium can present a Linux desktop UA on Android. Require handheld input
 // and a phone-sized screen rather than classifying narrow desktop windows.
 const shortSide=Math.min(screen.width,screen.height);
 const touch=n.maxTouchPoints>0&&(mode("(pointer: coarse)")||
  (mode("(any-pointer: coarse)")&&mode("(hover: none)")));
 const disguisedAndroid=/Linux/i.test(platform+" "+ua)&&!/CrOS/i.test(ua)&&
  shortSide>0&&shortSide<=799&&touch;
 const handheld=android||ios||disguisedAndroid||n.userAgentData?.mobile===true||/Windows Phone/i.test(ua);
 if(!handheld)return;
 root.dataset.dadHandheld="";
 if(document.currentScript?.hasAttribute("data-install-entry")&&!standalone)root.dataset.entryMode="install";
})();
