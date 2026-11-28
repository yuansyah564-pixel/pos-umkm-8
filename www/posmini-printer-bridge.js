/* Bridge printer native. Tidak mengubah UI POS Mini. */
(function () {
  const plugin = () => window.Capacitor && window.Capacitor.Plugins && window.Capacitor.Plugins.PosMiniPrinter;
  window.PosMiniPrinter = {
    available: async () => { const p=plugin(); if(!p) throw new Error('Fitur printer hanya tersedia di aplikasi Android'); return p.isAvailable(); },
    permissionStatus: async () => { const p=plugin(); if(!p) throw new Error('Fitur printer hanya tersedia di aplikasi Android'); return p.permissionStatus(); },
    diagnostics: async () => { const p=plugin(); if(!p) throw new Error('Fitur printer hanya tersedia di aplikasi Android'); return p.diagnostics(); },
    pairedDevices: async () => { const p=plugin(); if(!p) throw new Error('Fitur printer hanya tersedia di aplikasi Android'); try { return await p.pairedDevices(); } catch(e) { let d=null; try { d=await p.diagnostics(); } catch(_) {} const detail=d?` [Android ${d.sdkInt}; Manifest CONNECT=${d.manifestConnect}; Runtime CONNECT=${d.runtimeConnect}]`:''; throw new Error((e&&e.message?e.message:String(e))+detail); } },
    scan: async () => { const p=plugin(); if(!p) throw new Error('Fitur printer hanya tersedia di aplikasi Android'); try { return await p.scan(); } catch(e) { let d=null; try { d=await p.diagnostics(); } catch(_) {} const detail=d?` [Android ${d.sdkInt}; Manifest SCAN=${d.manifestScan}, CONNECT=${d.manifestConnect}; Runtime SCAN=${d.runtimeScan}, CONNECT=${d.runtimeConnect}]`:''; throw new Error((e&&e.message?e.message:String(e))+detail); } },
    pair: async address => { const p=plugin(); if(!p) throw new Error('Fitur printer hanya tersedia di aplikasi Android'); return p.pair({address}); },
    printHtmlPdf: async (address, html, paper='58mm', options={}) => { const p=plugin(); if(!p) throw new Error('Fitur printer hanya tersedia di aplikasi Android'); return p.printHtmlPdf({address,html,paper,barcodeLabels:!!options.barcodeLabels}); },
    printHtmlNative: async (address, html, paper='58mm') => { const p=plugin(); if(!p) throw new Error('Fitur printer hanya tersedia di aplikasi Android'); return p.printHtmlNative({address,html,paper}); },
    printRaw: async (address, bytes) => { const p=plugin(); if(!p) throw new Error('Fitur printer hanya tersedia di aplikasi Android'); const data=bytes instanceof Uint8Array?bytes:new Uint8Array(bytes); let s=''; for(let i=0;i<data.length;i++)s+=String.fromCharCode(data[i]); return p.printRaw({address,base64:btoa(s)}); },
    printTextWithLogo: async (address, text, paper='58mm', logoData='') => {
      const width = paper === '80mm' ? 576 : 384;
      const chars = paper === '80mm' ? 48 : 32;
      const ascii = value => String(value ?? '').replace(/[\u00A0\u202F]/g, ' ').normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '').replace(/[·•]/g, '-')
        .replace(/[–—]/g, '-').replace(/[^\x20-\x7E]/g, '?');
      const lines=[];
      for(const raw of String(text||'').replace(/\r/g,'').split('\n')){
        let line=ascii(raw); if(!line){lines.push('');continue;}
        while(line.length>chars){let cut=line.lastIndexOf(' ',chars);if(cut<Math.floor(chars*.55))cut=chars;lines.push(line.slice(0,cut).trimEnd());line=line.slice(cut).trimStart();}
        lines.push(line);
      }
      const bytes=[0x1B,0x40];
      if(logoData){
        const img=await new Promise((resolve,reject)=>{const im=new Image();im.onload=()=>resolve(im);im.onerror=()=>reject(new Error('Logo tidak dapat dibaca untuk dicetak'));im.src=logoData;});
        const maxW=width-32, maxH=120, scale=Math.min(maxW/img.naturalWidth,maxH/img.naturalHeight,1);
        const w=Math.max(1,Math.round(img.naturalWidth*scale)),h=Math.max(1,Math.round(img.naturalHeight*scale));
        const canvas=document.createElement('canvas');canvas.width=w;canvas.height=h;
        const ctx=canvas.getContext('2d',{willReadFrequently:true});ctx.fillStyle='#fff';ctx.fillRect(0,0,w,h);ctx.drawImage(img,0,0,w,h);
        const pixels=ctx.getImageData(0,0,w,h).data, rowBytes=Math.ceil(w/8);
        bytes.push(0x1B,0x61,0x01,0x1D,0x76,0x30,0x00,rowBytes&255,(rowBytes>>8)&255,h&255,(h>>8)&255);
        for(let y=0;y<h;y++)for(let bx=0;bx<rowBytes;bx++){let value=0;for(let bit=0;bit<8;bit++){const x=bx*8+bit;if(x<w){const i=(y*w+x)*4,lum=.299*pixels[i]+.587*pixels[i+1]+.114*pixels[i+2];if(lum<170)value|=(0x80>>bit);}}bytes.push(value);}
        bytes.push(0x0A,0x1B,0x61,0x00);
      }
      for(const line of lines){for(let i=0;i<line.length;i++)bytes.push(line.charCodeAt(i)&0x7F);bytes.push(0x0A);}
      bytes.push(0x0A,0x0A,0x0A);
      let binary='';for(let i=0;i<bytes.length;i++)binary+=String.fromCharCode(bytes[i]);
      const plugin=window.Capacitor&&window.Capacitor.Plugins&&window.Capacitor.Plugins.PosMiniPrinter;
      if(!plugin)throw new Error('Fitur printer hanya tersedia di aplikasi Android');
      return plugin.printRaw({address,base64:btoa(binary)});
    },
    printText: async (address, text, paper='58mm') => {
      const width = paper === '80mm' ? 48 : 32;
      const ascii = value => String(value ?? '')
        .normalize('NFD').replace(/[\u0300-\u036f]/g, '')
        .replace(/[·•]/g, '-').replace(/[–—]/g, '-')
        .replace(/[^\x20-\x7E]/g, '?');
      const lines = [];
      for (const raw of String(text || '').replace(/\r/g, '').split('\n')) {
        let line = ascii(raw);
        if (!line) { lines.push(''); continue; }
        while (line.length > width) {
          let cut = line.lastIndexOf(' ', width);
          if (cut < Math.floor(width * 0.55)) cut = width;
          lines.push(line.slice(0, cut).trimEnd());
          line = line.slice(cut).trimStart();
        }
        lines.push(line);
      }
      const payload = [0x1B, 0x40];
      for (const line of lines) {
        for (let i = 0; i < line.length; i++) payload.push(line.charCodeAt(i) & 0x7F);
        payload.push(0x0A);
      }
      payload.push(0x0A, 0x0A, 0x0A);
      return window.PosMiniPrinter.printRaw(address, new Uint8Array(payload));
    },
    onDeviceFound: callback => { const p=plugin(); if(!p) return null; return p.addListener('deviceFound',callback); },
    onScanFinished: callback => { const p=plugin(); if(!p) return null; return p.addListener('scanFinished',callback); }
  };
})();
