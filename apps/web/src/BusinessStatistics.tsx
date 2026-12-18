import React, {useEffect, useMemo, useState} from 'react';
import {CustomerStatistics} from './Statistics';
import {formatBusinessDate, indiaBusinessDate} from './billDates';

type Item = any;
type Cost = {sale_id:string;product_id:string;sale_date:string;quantity:string;revenue:string;allocated:string;cost:string};
type Payment = {party_type:string;party_name:string;payment_date:string;amount:string;discount:string;cash:string|null;account:string|null};
type Props = {parties:Item[];bills:Item[];dealerBills:Item[];onViewBill?:(x:Item)=>void;loadStockHistory?:(date:string)=>Promise<{rows:Item[]}>;loadPayments:()=>Promise<Payment[]>;loadCosts:()=>Promise<Cost[]>};
type EverydayCalendarProps = {
 selectedDate:string;
 onSelectDate:(date:string)=>void;
 bills:Item[];
 dealerBills:Item[];
 onViewBill:(x:Item)=>void;
 loadStockHistory:(date:string)=>Promise<{rows:Item[]}>;
 loadPayments:()=>Promise<Payment[]>;
 loadCosts:()=>Promise<Cost[]>;
};
const n=(v:any)=>Number(v||0);
const matchesName=(name:string,query:string)=>query.trim().toLocaleLowerCase().split(/\s+/).filter(Boolean).every(word=>name.toLocaleLowerCase().includes(word));
const money=(v:number)=>'₹'+v.toLocaleString('en-IN',{minimumFractionDigits:2,maximumFractionDigits:2});
const qty=(v:number)=>v.toLocaleString('en-IN',{maximumFractionDigits:3});
const label=(m:string)=>new Date(Number(m.slice(0,4)),Number(m.slice(5,7))-1,1).toLocaleString('en-IN',{month:'long',year:'numeric'});
function shift(m:string,offset:number){const d=new Date(Date.UTC(Number(m.slice(0,4)),Number(m.slice(5,7))-1+offset,1));return d.toISOString().slice(0,7)}
function Ranking({title,rows,unit='money'}:{title:string;rows:{name:string;value:number;detail?:string}[];unit?:string}){const max=Math.max(0,...rows.map(x=>x.value));return <div className="biz-panel"><h3>{title}</h3>{rows.length===0?<p>No records for this period.</p>:<div className="statistics-list">{rows.map((r,i)=><div className="statistics-row" key={r.name}><span className="statistics-rank">{i+1}</span><div className="statistics-detail"><strong>{r.name}</strong>{r.detail&&<small>{r.detail}</small>}<div className="statistics-track"><div style={{width:`${max>0?Math.max(0,r.value)/max*100:0}%`}}/></div></div><strong>{unit==='money'?money(r.value):qty(r.value)}</strong></div>)}</div>}</div>}

export function BusinessStatistics({parties,bills,dealerBills,loadPayments,loadCosts}:Props){
 const [month,setMonth]=useState(indiaBusinessDate().slice(0,7));
 const [view,setView]=useState<'choose'|'calendar'|'customers'>('choose');
 const [payments,setPayments]=useState<Payment[]>([]),[costs,setCosts]=useState<Cost[]>([]),[loading,setLoading]=useState(true),[error,setError]=useState('');
 useEffect(()=>{let active=true;Promise.all([loadPayments(),loadCosts()]).then(([p,c])=>{if(active){setPayments(p);setCosts(c)}}).catch(()=>{if(active)setError('Could not load payment or cost data. Refresh to try again.')}).finally(()=>{if(active)setLoading(false)});return()=>{active=false}},[]);
 const model=useMemo(()=>{
  const sales=bills.filter(x=>String(x.sale_date||'').startsWith(month));
  const purchases=dealerBills.filter(x=>String(x.bill_date||'').startsWith(month));
  const paid=payments.filter(x=>String(x.payment_date||'').slice(0,7)===month&&x.party_type==='customer');
  const monthCosts=costs.filter(x=>x.sale_date.startsWith(month));
  const incomplete=monthCosts.some(x=>Math.abs(n(x.quantity)-n(x.allocated))>0.0001);
  const salesTotal=sales.reduce((a,x)=>a+n(x.current_total),0), costTotal=monthCosts.reduce((a,x)=>a+n(x.cost),0);
  const groups=new Map<string,{name:string;quantity:number;value:number;cost:number;incomplete:boolean}>();
  for(const bill of sales) for(const item of bill.items||[]){const key=String(item.product_id),old=groups.get(key)||{name:item.fruit,quantity:0,value:0,cost:0,incomplete:false};old.quantity+=n(item.quantity);old.value+=n(item.total_price);groups.set(key,old)}
  for(const line of monthCosts){const item=groups.get(String(line.product_id));if(item){item.cost+=n(line.cost);item.incomplete ||= Math.abs(n(line.quantity)-n(line.allocated))>0.0001}}
  const fruits=[...groups.values()];
  const customers=new Map<string,number>();for(const b of sales)customers.set(b.customer,(customers.get(b.customer)||0)+n(b.current_total));
  const daily=new Map<string,number>();for(const b of sales){const d=String(b.sale_date).slice(0,10);daily.set(d,(daily.get(d)||0)+n(b.current_total))}
  const discounts=sales.reduce((a,b)=>a+n(b.base_less_amount),0)+paid.reduce((a,p)=>a+n(p.discount),0);
  return {sales,purchases,paid,monthCosts,incomplete,salesTotal,costTotal,fruits,customers,daily,discounts};
 },[month,bills,dealerBills,payments,costs]);
 const first=new Date(Number(month.slice(0,4)),Number(month.slice(5))-1,1).getDay(),days=new Date(Number(month.slice(0,4)),Number(month.slice(5)),0).getDate();
 const comparisons=[...[-3,-2,-1,0].map(v=>shift(month,v)),...[-3,-2,-1].map(y=>`${Number(month.slice(0,4))+y}-${month.slice(5)}`)];
 return <><section className="business-stats"><div className="biz-heading"><div><span className="biz-eyebrow">GIRI FRUITS · BUSINESS INSIGHTS</span><h2>Statistics</h2><p>Current outstanding balances across all dates.</p></div></div><div className="biz-cards">{[['Customer outstanding',money(parties.filter(p=>p.role==='retailer').reduce((a,p)=>a+n(p.to_pay),0))],['Dealer outstanding',money(parties.filter(p=>p.role==='supplier').reduce((a,p)=>a+n(p.to_pay),0))]].map(([title,value])=><div className="biz-card" key={title}><small>{title}</small><strong>{value}</strong><span>Current balance · all dates</span></div>)}</div><label>Choose statistics <select value={view} onChange={e=>setView(e.target.value as 'choose'|'calendar'|'customers')}><option value="choose">Select a view</option><option value="calendar">Business calendar</option><option value="customers">Customer statistics</option></select></label></section>{view==='calendar'&&<section className="business-stats"><div className="biz-heading"><div><span className="biz-eyebrow">GIRI FRUITS · BUSINESS INSIGHTS</span><h2>Business calendar</h2><p>Monthly sales, payments and fruit performance.</p></div><button className="secondary" onClick={()=>{const t=indiaBusinessDate();setMonth(t.slice(0,7))}}>This month</button></div>
 {error&&<p role="alert">{error}</p>}{loading&&<p>Loading payment and cost data…</p>}
 <div className="biz-calendar-head"><button className="secondary" aria-label="Previous month" onClick={()=>setMonth(shift(month,-1))}>←</button><h3>{label(month)}</h3><button className="secondary" aria-label="Next month" onClick={()=>setMonth(shift(month,1))}>→</button><input aria-label="Select month" type="month" value={month} onChange={e=>{if(e.target.value)setMonth(e.target.value)}}/></div>
 <div className="biz-calendar">{['Sun','Mon','Tue','Wed','Thu','Fri','Sat'].map(x=><strong className="biz-weekday" key={x}>{x}</strong>)}{Array.from({length:first},(_,i)=><div key={'e'+i}/>)}{Array.from({length:days},(_,i)=>{const date=month+'-'+String(i+1).padStart(2,'0');return <div key={date} className="biz-day"><span>{i+1}</span><small>{model.daily.has(date)?money(model.daily.get(date)!):'—'}</small></div>})}</div><p className="statistics-note">Calendar amounts are customer bill totals by bill date. Monthly totals and rankings are shown below. For day-by-day details, open Everyday Report.</p>
 <div className="biz-cards">{[['Customer bills',money(model.salesTotal),`${model.sales.length} bills`],['Dealer bills',money(model.purchases.reduce((a,x)=>a+n(x.current_total),0)),`${model.purchases.length} bills`],['Collected',money(model.paid.reduce((a,x)=>a+n(x.amount),0)),`${model.paid.length} payment entries`],['Estimated gross profit',loading||error||model.incomplete?'Unavailable':money(model.salesTotal-model.costTotal),'Sales less allocated fruit costs'],['Discounts',money(model.discounts),'Bill and payment discounts']].map(([title,value,sub])=><div className="biz-card" key={title}><small>{title}</small><strong>{value}</strong><span>{sub}</span></div>)}</div>
 <p className="statistics-note">Estimated gross profit uses recorded sale allocations and bill totals; it excludes payment discounts, coolie and other expenses. Fruit profit uses fruit sales before bill-level discounts. Missing allocations make profit unavailable.</p>
 <div className="biz-grid"><Ranking title="Most sold fruits · quantity" unit="quantity" rows={model.fruits.sort((a,b)=>b.quantity-a.quantity).map(x=>({name:x.name,value:x.quantity,detail:`Sales ${money(x.value)}`}))}/><Ranking title="Most sold fruits · sales value" rows={[...model.fruits].sort((a,b)=>b.value-a.value).map(x=>({name:x.name,value:x.value,detail:`Quantity ${qty(x.quantity)}`}))}/><Ranking title="Most profitable fruits · estimated" rows={loading||error?[]:[...model.fruits].filter(x=>!x.incomplete).sort((a,b)=>(b.value-b.cost)-(a.value-a.cost)).map(x=>({name:x.name,value:x.value-x.cost,detail:'Before bill discounts and expenses'}))}/><Ranking title="Top customers · bill value" rows={[...model.customers].sort((a,b)=>b[1]-a[1]).map(([name,value])=>({name,value}))}/></div>
 <div className="biz-panel"><h3>Monthly comparison</h3><p>Previous three months and the same month in the previous three years. Current values reflect active bills.</p><div className="statement-table-wrap"><table><thead><tr><th>Month</th><th>Customer bills</th><th>Dealer bills</th><th>Customer collections</th><th>Estimated gross profit</th></tr></thead><tbody>{comparisons.map(m=>{const bs=bills.filter(b=>String(b.sale_date||'').startsWith(m)),ds=dealerBills.filter(b=>String(b.bill_date||'').startsWith(m)),ps=payments.filter(p=>p.party_type==='customer'&&String(p.payment_date||'').startsWith(m)),cs=costs.filter(c=>c.sale_date.startsWith(m));const has=bs.length||ds.length||ps.length;return <tr key={m}><td>{label(m)}{m===month?' · selected':''}</td><td>{has?money(bs.reduce((a,b)=>a+n(b.current_total),0)):'No data'}</td><td>{has?money(ds.reduce((a,b)=>a+n(b.current_total),0)):'—'}</td><td>{has&&!loading&&!error?money(ps.reduce((a,p)=>a+n(p.amount),0)):'—'}</td><td>{has&&!loading&&!error&&!cs.some(c=>Math.abs(n(c.quantity)-n(c.allocated))>0.0001)?money(bs.reduce((a,b)=>a+n(b.current_total),0)-cs.reduce((a,c)=>a+n(c.cost),0)):'—'}</td></tr>})}</tbody></table></div></div>
 </section>}{view==='customers'&&<CustomerStatistics parties={parties} bills={bills} loadPayments={loadPayments}/>}</>;
}

export function EverydayCalendar({selectedDate,onSelectDate,bills,dealerBills,onViewBill,loadStockHistory,loadPayments,loadCosts}:EverydayCalendarProps){
 const [month,setMonth]=useState(selectedDate.slice(0,7));
 useEffect(()=>{if(selectedDate)setMonth(selectedDate.slice(0,7))},[selectedDate]);
 const [customerSearch,setCustomerSearch]=useState(''),[dealerSearch,setDealerSearch]=useState(''),[paymentSearch,setPaymentSearch]=useState('');
 useEffect(()=>{setCustomerSearch('');setDealerSearch('');setPaymentSearch('')},[selectedDate]);
 const [history,setHistory]=useState<Item[]|null>(null),[historyError,setHistoryError]=useState(''),[historyLoading,setHistoryLoading]=useState(false);
 useEffect(()=>{if(!selectedDate){setHistory(null);setHistoryError('');return}let active=true;setHistory(null);setHistoryError('');setHistoryLoading(true);loadStockHistory(selectedDate).then(data=>{if(active)setHistory(data.rows)}).catch(e=>{if(active)setHistoryError(e instanceof Error?e.message:'Could not load stock history')}).finally(()=>{if(active)setHistoryLoading(false)});return()=>{active=false}},[selectedDate]);
 const [payments,setPayments]=useState<Payment[]>([]),[costs,setCosts]=useState<Cost[]>([]),[loading,setLoading]=useState(true),[error,setError]=useState('');
 useEffect(()=>{let active=true;Promise.all([loadPayments(),loadCosts()]).then(([p,c])=>{if(active){setPayments(p);setCosts(c)}}).catch(()=>{if(active)setError('Could not load payment or cost data. Refresh to try again.')}).finally(()=>{if(active)setLoading(false)});return()=>{active=false}},[]);
 const daily=useMemo(()=>{
  const map=new Map<string,number>();
  for(const b of bills){
   const d=String(b.sale_date||'').slice(0,10);
   if(d.startsWith(month))map.set(d,(map.get(d)||0)+n(b.current_total));
  }
  return map;
 },[month,bills]);
 const selectedSales=bills.filter(x=>String(x.sale_date).slice(0,10)===selectedDate);
 const selectedDealer=dealerBills.filter(x=>String(x.bill_date).slice(0,10)===selectedDate);
 const selectedPaid=payments.filter(x=>String(x.payment_date).slice(0,10)===selectedDate&&x.party_type==='customer');
 const dayCosts=costs.filter(x=>x.sale_date===selectedDate),dayIncomplete=dayCosts.some(x=>Math.abs(n(x.quantity)-n(x.allocated))>0.0001);
 const dayFruit=new Map<string,{name:string;quantity:number;value:number;cost:number;incomplete:boolean}>();
 for(const b of selectedSales)for(const i of b.items||[]){const k=String(i.product_id),v=dayFruit.get(k)||{name:i.fruit,quantity:0,value:0,cost:0,incomplete:false};v.quantity+=n(i.quantity);v.value+=n(i.total_price);dayFruit.set(k,v)}
 for(const c of dayCosts){const v=dayFruit.get(String(c.product_id));if(v){v.cost+=n(c.cost);v.incomplete ||= Math.abs(n(c.quantity)-n(c.allocated))>0.0001}}
 const first=new Date(Number(month.slice(0,4)),Number(month.slice(5))-1,1).getDay(),days=new Date(Number(month.slice(0,4)),Number(month.slice(5)),0).getDate();

 return <div className="business-stats">
  <div className="biz-heading"><div><span className="biz-eyebrow">GIRI FRUITS · BUSINESS CALENDAR</span><h3>Select date</h3><p>Showing data for {formatBusinessDate(selectedDate)}. Click any date to view its report.</p></div><button type="button" className="secondary" onClick={()=>{const t=indiaBusinessDate();setMonth(t.slice(0,7));onSelectDate(t)}}>Today</button></div>
  {error&&<p role="alert">{error}</p>}{loading&&<p>Loading payment and cost data…</p>}
  <div className="biz-calendar-head"><button type="button" className="secondary" aria-label="Previous month" onClick={()=>setMonth(shift(month,-1))}>←</button><h3>{label(month)}</h3><button type="button" className="secondary" aria-label="Next month" onClick={()=>setMonth(shift(month,1))}>→</button><input aria-label="Select month" type="month" value={month} onChange={e=>{if(e.target.value)setMonth(e.target.value)}}/></div>
  <div className="biz-calendar">{['Sun','Mon','Tue','Wed','Thu','Fri','Sat'].map(x=><strong className="biz-weekday" key={x}>{x}</strong>)}{Array.from({length:first},(_,i)=><div key={'e'+i}/>)}{Array.from({length:days},(_,i)=>{const date=month+'-'+String(i+1).padStart(2,'0');return <button type="button" key={date} className={'biz-day '+(date===selectedDate?'selected':'')} onClick={()=>onSelectDate(date)}><span>{i+1}</span><small>{daily.has(date)?money(daily.get(date)!):'—'}</small></button>})}</div>
  <p className="statistics-note">Calendar amounts are customer bill totals by bill date. Select a day to see its details.</p>
  <div className="biz-panel"><h3>Activity on {formatBusinessDate(selectedDate)}</h3><p>Shows records by bill or payment date. Edits and deletions are not a complete activity log.</p><div className="biz-activity-tables"><div><h4>Customer bills · {selectedSales.length}</h4><input aria-label="Search customer bills by name" placeholder="Search customer" value={customerSearch} onChange={e=>setCustomerSearch(e.target.value)}/><div className="statement-table-wrap"><table><thead><tr><th>Bill</th><th>Customer</th><th>Current bill</th></tr></thead><tbody>{selectedSales.filter(b=>matchesName(b.customer||'',customerSearch)).map(b=><tr key={b.id}><td><button type="button" className="link-button" onClick={()=>onViewBill(b)}>GF-{String(b.id).padStart(5,'0')}</button></td><td>{b.customer}</td><td>{money(n(b.current_total))}</td></tr>)}</tbody></table></div>{!selectedSales.filter(b=>matchesName(b.customer||'',customerSearch)).length&&<p>{customerSearch?'No matching customer bills.':'No customer bills.'}</p>}</div><div><h4>Dealer bills · {selectedDealer.length}</h4><input aria-label="Search dealer bills by name" placeholder="Search dealer" value={dealerSearch} onChange={e=>setDealerSearch(e.target.value)}/><div className="statement-table-wrap"><table><thead><tr><th>Bill</th><th>Dealer</th><th>Current bill</th></tr></thead><tbody>{selectedDealer.filter(b=>matchesName(b.dealer||'',dealerSearch)).map(b=><tr key={b.id}><td><button type="button" className="link-button" onClick={()=>onViewBill(b)}>DB-{String(b.id).padStart(5,'0')}</button></td><td>{b.dealer}</td><td>{money(n(b.current_total))}</td></tr>)}</tbody></table></div>{!selectedDealer.filter(b=>matchesName(b.dealer||'',dealerSearch)).length&&<p>{dealerSearch?'No matching dealer bills.':'No dealer bills.'}</p>}</div><div><h4>Customer payments · {selectedPaid.length}</h4><input aria-label="Search customer payments by name" placeholder="Search customer" value={paymentSearch} onChange={e=>setPaymentSearch(e.target.value)}/><div className="statement-table-wrap"><table><thead><tr><th>Customer</th><th>Amount paid</th><th>Cash</th><th>Account</th></tr></thead><tbody>{selectedPaid.filter(p=>matchesName(p.party_name||'',paymentSearch)).map((p,i)=><tr key={i}><td>{p.party_name}</td><td>{money(n(p.amount))}</td><td>{p.cash==null?'Unrecorded':money(n(p.cash))}</td><td>{p.account==null?'Unrecorded':money(n(p.account))}</td></tr>)}</tbody></table></div>{!selectedPaid.filter(p=>matchesName(p.party_name||'',paymentSearch)).length&&<p>{paymentSearch?'No matching payments.':'No payments recorded.'}</p>}</div></div><hr className="biz-section-divider"/><h4>Balance sheet · {formatBusinessDate(selectedDate)}</h4><p>{selectedDate===indiaBusinessDate()?'Current stock as of now.':'Stock at the end of the selected day.'} Stock history is available from the day tracking was enabled.</p>{historyLoading&&<p>Loading balance sheet…</p>}{historyError&&<p role="alert">{historyError}</p>}{history&&<div className="statement-table-wrap"><table><thead><tr><th>Fruit</th><th>Remaining quantity</th></tr></thead><tbody>{[...history].filter(x=>n(x.boxes)>0).sort((a,b)=>n(b.boxes)-n(a.boxes)||a.name.localeCompare(b.name)).map(x=><tr key={x.id}><td>{x.name}</td><td>{qty(n(x.boxes))}</td></tr>)}</tbody></table>{!history.some(x=>n(x.boxes)>0)&&<p>No remaining stock.</p>}</div>}<hr className="biz-section-divider"/><h4>Fruit sales and estimated gross profit</h4><p>Day profit: {loading||error||dayIncomplete?'Unavailable':money(selectedSales.reduce((a,b)=>a+n(b.current_total),0)-dayCosts.reduce((a,c)=>a+n(c.cost),0))}</p><div className="statement-table-wrap"><table><thead><tr><th>Fruit</th><th>Quantity</th><th>Sales value</th><th>Estimated profit</th></tr></thead><tbody>{[...dayFruit.values()].sort((a,b)=>b.quantity-a.quantity).map(x=><tr key={x.name}><td>{x.name}</td><td>{qty(x.quantity)}</td><td>{money(x.value)}</td><td>{loading||error||x.incomplete?'Unavailable':money(x.value-x.cost)}</td></tr>)}</tbody></table></div>{!dayFruit.size&&<p>No fruit sales.</p>}</div>
 </div>;
}
