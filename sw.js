// 삼성 인터넷이 설치 창을 내주려면 서비스 워커가 있어야 한다. 그 조건만 채우는 파일이라 아무것도 저장하거나 바꾸지 않는다.
addEventListener('install',()=>skipWaiting());
addEventListener('activate',e=>e.waitUntil(clients.claim()));
addEventListener('fetch',()=>{});
