// English mode: translates Chinese text in the rendered page (and shared text) phrase by phrase.
const EN = {"选择牌子 Brand":"Choose brand","💸 Refund 退款表（Full loan / Cancel）":"💸 Refund form (Full loan / Cancel)","Vehicle No (车牌)":"Vehicle No","Email (IBG 必填)":"Email (required for IBG)","Relationship（不是本人才填）":"Relationship (only if not the customer)","户口必须是顾客本人的名字，不然要另外填 Alternative Payee form。记得附上银行户口 statement 头页和 IC。":"The account must be in the customer's name, otherwise attach an Alternative Payee form. Attach the bank statement header page and IC.",'💰 LOU 出了 · 算余额':'💰 LOU approved · Balance','🚗 车到了 · EHAK 信':'🚗 Car arrived · EHAK letter','名字、IC 从顾客资料拿。车到了填 Engine No 和 Chassis No，生成 PDF 交给银行。':'Name and IC come from the customer. When the car arrives, fill in Engine No and Chassis No, then create the PDF for the bank.','To 银行 Bank':'To Bank','Engine No / Chassis No 还没填':'Engine No / Chassis No not filled yet','💰 LOU 出了 · 算余额 Balance Payment':'💰 LOU approved · Balance Payment','资料从 VSO 自动带过来，全部可以改。LOU 批的贷款额填在 Loan Amt。':'Filled from the VSO; everything can be edited. Put the LOU loan amount in Loan Amt.','已付 Payment':'Payment','扣 Discount 后':'After discount','扣 Loan 后 顾客要付':'Customer pays after loan','还欠 Short payment':'Short payment','多付 Overpaid':'Overpaid','已付清 Fully paid':'Fully paid','生成 PDF':'Create PDF',
'已复制':'Copied','价钱未填':'No price','确定':'OK','取消':'Cancel','关闭':'Close','出错':'Error','车辆':'Cars','价钱':'Price','新增':'Add',
'搜索车款':'Search cars','找不到':'Not found','还没有车辆':'No cars yet','按右上角「＋':'Tap "+','新增」加车款、价钱和':'Add" at top right to add cars, prices and',
'不含保险）':'excl. insurance)','特价':'Special price','省':'save','月供约':'Monthly approx.','首付':'Down payment','年，利率':'years, interest',
'编辑':'Edit','不含保险':'excl. insurance','按右上角「编辑」填价钱':'Tap "Edit" at top right to add the price','优惠贷款利率':'Promo loan rate','年）':'years)',
'路税':'Road tax','年':'years','算贷款':'Calculate loan','分享价钱':'Share price','打开':'Open','分享':'Share','还没有':'No','按「编辑」加图片（可以直接拍照）或':'Tap "Edit" to add images (or take a photo) or',
'编辑车辆':'Edit car','新增车辆':'Add car','品牌':'Brand','例':'e.g.','型号':'Model','版本':'Variant','年份':'Year','回扣':'Rebate','特价折扣':'Special discount',
'没有就留空）':'leave blank if none)','优惠贷款年数':'Promo loan years','每年路税':'Road tax per year','价钱表上的':'from the price list','建议保额':'Suggested sum insured',
'优惠':'Promo','送':'Free','年保养':'years service','备注':'Notes','规格':'Specs','颜色、规格、库存':'colours, specs, stock','车子照片':'Car photo','选照片':'Choose photo',
'拍照':'Take photo','移除':'Remove','图片或':'images or','可多选）':'multiple allowed)','加':'Add','保存':'Save','删除这辆车':'Delete this car','没有照片':'No photo',
'处理中':'Processing','读不到这张照片':'Cannot read this photo','处理':'Processing','个文件':'files','读不到':'Cannot read','文件':'File','请填品牌或型号':'Please enter brand or model',
'保存失败（文件可能太大）':'Save failed (file may be too large)','已保存':'Saved','确定删除「':'Delete "','也会一起删除。':'will be deleted too.','删除':'Delete','已删除':'Deleted',
'贷款报价':'Loan quote','车款':'Car','车价':'Price','折扣':'Discount','贷款额':'Loan amount','利率':'Interest','年数':'Years','个月':'months','月供':'Monthly',
'总利息':'Total interest','总还款':'Total repayment','保险估算':'Insurance estimate','保额':'Sum insured','约':'approx.','提车要准备':'Cash needed at delivery',
'保险':'Insurance','保险 & 提车费用':'Insurance & delivery costs','保险 Insurance (RM)':'Insurance (RM)','保险 Insurance':'Insurance','保险公司报的价':'Insurer quote','其他':'Other','仅供参考，以银行批准及保险公司报价为准':'For reference only, subject to bank approval and insurer quote','贷款计算':'Loan calculator',
'重设':'Reset','算法':'Method','马来西亚车贷':'Malaysian car loan','递减余额':'Reducing balance','算月供':'Monthly','反算车价':'Affordability','车种':'Vehicle type',
'电动车':'EV','按':'by','算':'','汽油':'Petrol','西马（':'Peninsular (','私人车':'private car','公司车价钱。':'company car price.','用':'Using',
'新算法（按马达':'new formula (by motor','我们车款的路税（价钱表）':'Road tax of our cars (price list)','车款还没填路税':'Road tax not set for this car',
'第一年路税已经包括在':'First-year road tax is included in the','价钱里面。':'price.','马达功率':'Motor power','引擎容量':'Engine capacity','西马私人车':'Peninsular private car',
'输入马达':'Enter motor','看':'see','规格表）':'spec sheet)','输入引擎':'Enter engine','顾客每月能供多少？':'How much can the customer pay monthly?',
'顾客有多少钱付首付？':'How much down payment does the customer have?','每年':'per year','手动输入价钱':'Enter price manually','提车费用（估算）':'Delivery costs (estimate)',
'留空':'leave blank','用净车价':'uses nett price','无索赔折扣':'No-claim discount','新司机':'New driver','没有':'None','其他费用':'Other fees','配件等':'accessories etc.',
'输入车价就会算出月供':'Enter a price to see the monthly instalment','每月供款':'Monthly instalment','净车价':'Nett price','实际年利率':'Effective annual rate',
'提车要准备的现金（估算）':'Cash needed at delivery (estimate)','印花税。费率在「设置」改。实际以保险公司报价为准。':'stamp duty. Change rates in "Settings". Insurer quote prevails.',
'第一个月供':'First instalment','之后每年':'then every year','银行利率对比（':'Bank rate comparison (','银行':'Bank',
'最便宜的排第一。点银行名可以用那个利率。':'Cheapest first. Tap a bank to use its rate.','还没有银行利率。去「设置':'No bank rates yet. Go to "Settings',
'银行利率」加，例如':'Bank rates" to add, e.g.','分享报价':'Share quote','存到顾客':'Save to customer','已换成':'Switched to','输入顾客每月能供多少，':'Enter what the customer can pay monthly,',
'就会算出他买得起多少钱的车':'to see the car price they can afford','顾客买得起的车价（最高）':'Affordable car price (max)','最多可以贷':'Max loan','每月供':'Monthly',
'推荐车款（用现在的利率算，已扣回扣）':'Suggested cars (current rate, after rebate)','超出':'over','点车款可以去「算月供」看详细。':'Tap a car to see details in "Monthly".',
'存到哪个顾客？':'Save to which customer?','新顾客':'New customer','搜索名字':'Search name','电话':'Phone','没有顾客':'No customers','已存到':'Saved to',
'跟进中':'Following up','已订车':'Booked','保险 Insurance (RM) — 填了图上才写 OTR':'Insurance (RM) - fill in to show OTR','做精美月供图（发给顾客）':'Instalment image for customer','LOU 出了':'LOU out','车到了':'Car arrived','去备份':'Back up','还没备份过资料。手机坏了/丢了资料会全部不见，现在备份？':'No backup yet. If the phone is lost all data is gone. Back up now?','已交车':'Delivered','没成交':'Lost','顾客':'Customers','全部':'All','要跟进':'Follow up','跟进':'Follow-up','到期）':'due)',
'还没有顾客':'No customers yet','新增」':'Add"','顾客资料':'Customer','地址':'Address','有兴趣的车':'Interested car','来源':'Source','跟进日期':'Follow-up date',
'建档日期':'Created','打电话':'Call','改状态':'Change status','跟进记录':'Follow-up log','打了电话，星期六来试车':'Called, test drive on Saturday','车':'Car','贷款':'Loan',
'还没有。去「贷款」页算好后按「存到顾客」。':'None yet. Calculate on the "Loan" page, then tap "Save to customer".','月供图':'Instalment image','填写':'Fill','扣':'',
'顾客文件':'Customer files','放':'Add','糧單、银行批准信、':'payslips, bank approval letter,','签名照等':'signed photos etc.','加文件':'Add files','合成一个':'Merge into one',
'删除顾客':'Delete customer','已加入':'Added','删除这个文件？':'Delete this file?','明天':'tomorrow','天后':'days later','星期':'week','清除':'Clear',
'删除这条记录？':'Delete this log?','删除这个报价？':'Delete this quote?','确定删除顾客「':'Delete customer "','所有记录会不见。':'All records will be lost.',
'编辑顾客':'Edit customer','新增顾客':'Add customer','名字':'Name','身份证号码':'IC number','没选':'none','颜色':'Colour','其他车款':'Other car','要求':'requests',
'朋友介绍':'Referral','状态':'Status','预算、':'budget,','贷款情况':'loan situation','请填名字':'Please enter a name','婚姻':'Marital','种族':'Race','收入':'Income',
'买家类型':'Buyer type','职业':'Occupation','年龄':'Age','联络方式':'Contact channel','顾客名字、':'Customer name,','地址、电话、':'address, phone,',
'会自动从顾客资料拿。价钱已按价钱表拆好，全部可以改。':'come from the customer profile. Prices are split per the price list and can all be edited.',
'日期':'Date','就填全额':'enter the full amount','收据号码':'receipt no.','名称':'name','交车月份':'Delivery month','交车年份':'Delivery year','生成':'Create',
'退现金给顾客':'Cash refund to customer','生成中':'Creating','还没有文件':'No files yet','合成中':'Merging','贷款文件':'loan documents','加密的':'Encrypted',
'可能合不了）':'may fail to merge)','这个月':'This month','填':'enter','年数（用逗号分开）':'Years (comma separated)','把这个':'Save this','存到车款（这个月都用）':'to the car (use all month)',
'分享图片':'Share image','去「设置」填银行利率，这里就会出现按钮':'Add bank rates in "Settings" to show buttons here','设置':'Settings',
'我的资料（分享时显示在下面）':'My details (shown when sharing)','销售员名字':'Salesperson name','公司':'Company','展销厅':'showroom','贷款预设':'Loan defaults',
'马来西亚车贷）':'Malaysian car loan)','递减余额）':'reducing balance)','银行利率（贷款页会一起对比）':'Bank rates (compared on the Loan page)','每行一家银行':'One bank per line',
'利率常常变，请用你从银行拿到的最新利率。':'Rates change often; use the latest rates from the bank.','保险费率':'Insurance rate','保额的几':'of sum insured','未扣':'before',
'估算方法':'Estimate method','费率':'rate','印花税。如果跟你们平时报的保险价差很多，就调整这个':'stamp duty. Adjust if it differs a lot from your usual quotes',
'保存设置':'Save settings','资料备份':'Backup','目前有':'Currently','辆车、':'cars,','个顾客。':'customers.','所有资料只存在这台手机里。卸载':'All data is stored only on this phone. Uninstalling',
'或「清除数据」会全部不见，请定期备份（存到':'or "Clear data" erases everything, so back up regularly (save to','或':'or','给自己）。换手机时用「还原」导入。':'to yourself). Use "Restore" on a new phone.',
'备份全部资料':'Back up all data','从备份还原':'Restore from backup','导出顾客名单':'Export customer list','设置已保存':'Settings saved','准备备份':'Preparing backup',
'这不是备份文件':'This is not a backup file','这不是':'This is not a','的备份文件':'backup file','导入':'Import','个顾客？相同的资料会被备份里的覆盖，其他资料保留。':'customers? Matching records are overwritten, others are kept.',
'还原完成':'Restore complete','最新月供报价':'Latest instalment quote','保修':'Warranty','年无限里程整车':'years unlimited-mileage vehicle','年或':'years or','高压电池和组件':'high-voltage battery & components',
'家用充电器':'home charger','充电器':'charger','年无限上网':'years unlimited data','年贷款利率':'years loan rate','指定银行）':'selected banks)','补贴':'subsidy','到':'until',
'月底）':'month end)','转接头':'adapter','内装':'Interior','白内装只限':'white interior only for','的':'','年每月':'years, monthly','上网':'data','年贷款利率低至':'years loan rate from',
'私人':'private','纯电':'Full EV','电池':'battery','续航':'range','秒':'s','快充':'Fast charge','分钟':'min','后驱':'RWD','头灯':'headlamps','驾驶辅助':'driver assist',
'摄像头':'camera','送充电器、':'free charger,','刀片电池':'Blade battery','极速':'Top speed','小时':'hours','寸':'-inch','车重':'Weight','屏幕':'screen','全景天窗':'panoramic roof',
'电动尾门':'power tailgate','抬头显示':'HUD','前座通风':'ventilated front seats','喇叭':'speakers','音响':'audio','色氛围灯':'-colour ambient light','最高配':'Top spec',
'比':'vs','多':'adds','按摩座椅':'massage seats','副驾':'passenger','向电动座椅':'-way power seat','记忆功能':'memory','副驾腿托':'passenger leg rest','新':'New',
'贷款低至':'loan from','插电混动':'Plug-in hybrid','引擎':'engine','电动马达':'electric motor','前驱':'FWD','纯电续航':'EV range','总续航':'Total range','油耗':'Fuel use',
'综合':'combined','寸轮胎':'-inch tyres','油箱':'fuel tank','详细配置看':'Full specs in','马力':'hp','最高配（':'Top spec (','月':'month','推出）':'launched)',
'语言':'Language','这个颜色还没有真车照片':'No real photo for this colour yet','中文':'Chinese','一年':'year','没保险':'excl. insurance','注册':'Registration','注册约':'Registration approx.','公司名下注册费':'Company registration fee','车牌':'Number plate','保额按车价估计':'Sum insured estimated from car price','请以保险公司为准':'please confirm with the insurer','官网':'official website','路税约':'Road tax approx.','估计':'estimated','含':'incl.','路税加倍':'road tax doubled','含配件':'incl. accessories','配件':'Accessories','日本原装':'Made in Japan (CBU)','人座':'-seater','座':'-seater','电动':'Electric','手排':'Manual','保额估计':'Sum insured (estimated)','介绍价优惠':'Introductory discount','介绍价':'Introductory price','另加':'plus','豁免':'exempt',"这台手机已激活":"This phone is activated","顾客管理需要激活授权":"Customer management needs a licence","把下面的":"Send the","设备号":"Device ID","发给卖家":"below to the seller","卖家会回你一串授权码":"the seller will reply with a licence code","复制设备号":"Copy Device ID","把卖家给你的授权码贴在这里":"Paste the licence code from the seller here","更换授权":"Change licence","激活":"Activate","当前授权":"Current licence","到期":"expires","永久":"lifetime","设备号已复制":"Device ID copied","授权码无效":"Invalid licence code","或不是这台手机的":"or not for this phone","激活成功":"Activated","点这里发送":"Tap here to send","准备中":"Preparing","加不了名字":"Could not add your name","改发原版":"sending the original","还没有车":"No cars yet","发给":"Send to","这辆车没有":"This car has no","发了":"Sent","全部牌子":"All brands","发给他":"Send to customer","存到电话簿":"Save to contacts","填一次就记住":"Fill in once and it is remembered; from now on","以后":"from now on","都用这个":"VSOs all use this","不影响其他牌子":"other brands are not affected","含注册号":"incl. reg. no.","最多":"max","行":"lines","底部":"bottom","右上角":"top right","图":"image","读不到这张图":"Cannot read this image","授权状态":"Licence status","已激活":"Activated","未激活":"Not activated","授权给":"Licensed to","顾客管理需要激活":"Customer management needs activation","设备号和授权在这里输入":"enter the Device ID and licence here","看设备号":"View Device ID","去激活":"Activate","同行":"Fellow","名录":"directory","那个牌子的":"that brand's","问货和价钱":"about stock and price","打开同行":"Open fellow","已授权锁定":"Locked by licence","要改名字或电话":"to change name or phone","请找卖家重发一份授权":"ask the seller for a new licence","读取中":"Loading","电脑地址":"PC address","同步密码":"Sync password","地址和密码在电脑版的":"The address and password are in the PC version's","看得到":"page","时会自动同步一次":"it syncs once automatically","上次同步":"Last sync","现在同步":"Sync now","文件夹双击":"folder, double-click","一次就好":"once only","手机":"Phone","在":"in","是":"is","手机连不到":"the phone cannot connect","去":"Go to","网络":"Network","改成":"change it to","桌面图标打开":"open with the Car Sales desktop icon","同步中":"Syncing","西马":"Peninsular","先填电脑地址":"Fill in the PC address first","请更新":"Please update","同步好了":"Synced","个顾客":"customers","同步失败":"Sync failed","下面的":"bottom","添加到主屏幕":"Add to Home Screen","在主屏幕打开后才激活":"Activate only after opening from the Home Screen","资料才不会被":"so your data is not","清掉":"cleared","价钱已更新":"Prices updated","款":"cars","名录只给已激活的用户看":"The directory is for activated users only","搜名字":"Search name","地区":"area","要加入或退出名录":"To join or leave the directory","请联络卖":"contact the person who sold you the","给你的人":"app","名录还是空的":"The directory is empty","已经":"It has been","天没备份了":"days since your last backup","手机坏了":"If your phone breaks","丢了资料会全部不见":"is lost, all data will be gone","现在备份":"back up now","顾客管理需要激活授权。把下面的「设备号」发给卖家，卖家会回你一串授权码。":"Customer management needs a licence. Send the Device ID below to the seller, and they will reply with a licence code.","地址 Address（最多 3 行）":"Address (max 3 lines)","预算":"Budget","库存":"stock",'银行户口 Bank account（Balance 表用）':'Bank account (for Balance form)','📊 本月':'📊 This month','订车':'Booked','交车':'Delivered'
};
const RUN = /[\u4e00-\u9fff][\u4e00-\u9fff\u3000-\u303f\uff00-\uffef，、]*/g;
const PUN = { '（': ' (', '）': ')', '：': ': ', '，': ', ', '、': ', ', '。': '. ', '「': '"', '」': '"', '？': '?', '！': '!', '；': '; ', '＋': '+' };
const trEN = trI18n;  // raw translator, also in Chinese mode (car notes are stored in English)
function trI18n(s) {
  if (!s || !/[\u4e00-\u9fff]/.test(s)) return s;
  const k = s.trim(); if (k in EN) return s.replace(k, EN[k]);   // whole mixed sentences, e.g. '扣 Loan 后 顾客要付'
  // bilingual label "中文 English (RM)": keep the English half (skip when digits follow, e.g. "已存到 e.MAS 7")
  s = s.split('\n').map(l => l.replace(/^(\s*[^\u4e00-\u9fff]{0,3}?)[\u4e00-\u9fff][\u4e00-\u9fff\u3000-\u303f\uff00-\uffef，、\s/]*?\s+(?=[A-Z][a-z][^0-9]*$)/, '$1')).join('\n');
  const tr = r => r in EN ? ' ' + EN[r] + ' ' : r;
  s = s.replace(RUN, r => r in EN ? tr(r) : r.split(/([\u3000-\u303f\uff00-\uffef，、]+)/).map(tr).join(''));
  return s.replace(/[（）：，、。「」？！；＋]/g, c => PUN[c]).replace(/ {2,}/g, ' ').replace(/\b([A-Z]{2,}) \1\b/g, '$1').replace(/ -seater/g, '-seater').replace(/(\d{4}) years (\d+) month end/g, 'end of $2/$1').replace(/ ([,.):;!?])/g, '$1').replace(/([("]) /g, '$1').replace(/(\d) -(?=inch|way|colour)/g, '$1-').replace(/\n /g, '\n').replace(/^ (?=\S)/, '').replace(/(\S) $/, '$1');
}
(function () {
  let lang = 'zh';
  try { lang = JSON.parse(localStorage.getItem('carsales_settings') || '{}').lang || 'zh'; } catch (e) { /* default */ }
  if (lang !== 'en') { window.trI18n = s => s; return; }
  document.documentElement.lang = 'en';
  const skip = n => { const p = n.parentNode; return !p || /^(TEXTAREA|SCRIPT|STYLE)$/.test(p.nodeName) || (p.nodeName === 'OPTION' && !p.hasAttribute('value')); };
  const walk = root => {
    if (root.nodeType === 3) { if (!skip(root)) { const t = trI18n(root.nodeValue); if (t !== root.nodeValue) root.nodeValue = t; } return; }
    if (root.nodeType !== 1 || /^(SCRIPT|STYLE)$/.test(root.nodeName)) return;
    for (const a of ['placeholder', 'title', 'aria-label']) if (root.hasAttribute(a)) root.setAttribute(a, trI18n(root.getAttribute(a)));
    if (root.nodeName === 'TEXTAREA') return;  // its placeholder is translated, never what the user typed
    root.childNodes.forEach(walk);
  };
  walk(document.body);
  new MutationObserver(ms => ms.forEach(m => m.type === 'characterData' ? walk(m.target) : m.addedNodes.forEach(walk)))
    .observe(document.body, { childList: true, subtree: true, characterData: true });
})();
