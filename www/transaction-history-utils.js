(function(root){
  'use strict';
  function dateKey(value){
    if(value===undefined||value===null||value==='')return '';
    if(typeof value==='number' && Number.isFinite(value)){
      const parsedNumber=new Date(value);
      if(Number.isNaN(parsedNumber.getTime()))return '';
      return `${parsedNumber.getFullYear()}-${String(parsedNumber.getMonth()+1).padStart(2,'0')}-${String(parsedNumber.getDate()).padStart(2,'0')}`;
    }
    const text=String(value).trim();
    const iso=text.match(/^(\d{4})-(\d{2})-(\d{2})/);
    if(iso)return `${iso[1]}-${iso[2]}-${iso[3]}`;
    const local=text.match(/^(\d{1,2})[\/.-](\d{1,2})[\/.-](\d{4})/);
    if(local)return `${local[3]}-${String(local[2]).padStart(2,'0')}-${String(local[1]).padStart(2,'0')}`;
    const parsed=new Date(text);
    if(Number.isNaN(parsed.getTime()))return '';
    const y=parsed.getFullYear(),m=String(parsed.getMonth()+1).padStart(2,'0'),d=String(parsed.getDate()).padStart(2,'0');
    return `${y}-${m}-${d}`;
  }
  function filter(sales,filters){
    const f=filters||{},nik=String(f.nik||'').trim(),from=String(f.from||''),to=String(f.to||'');
    if(from&&to&&from>to)return [];
    return (Array.isArray(sales)?sales:[]).filter(s=>{
      const rowNik=String(s?.nik||s?.cashierNik||s?.cashierNIK||s?.nikKasir||'').trim();
      if(nik&&rowNik!==nik)return false;
      if(from||to){const rawDate=[s?.date,s?.transactionDate,s?.createdAt,s?.timestamp].find(v=>v!==undefined&&v!==null&&String(v).trim()!=='');const key=dateKey(rawDate);if(!key)return false;if(from&&key<from)return false;if(to&&key>to)return false;}
      return true;
    });
  }
  root.TransactionHistoryUtils={dateKey,filter};
})(typeof window!=='undefined'?window:globalThis);
