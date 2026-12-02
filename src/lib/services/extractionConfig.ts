/**
 * Extraction field-mapping schema — configurable, aligned with SBDMA-ICMS shipment model
 * Candidate fields from A4. Not every field appears on every doc.
 */
export interface ExtractionFieldDef {
  key: string; // e.g. importerName
  labelAr: string;
  labelEn: string;
  section: string; // A5 sections
  dataType: 'string'|'number'|'date'|'enum';
  required?: boolean;
  patterns?: string[]; // regex hints
  examples?: string[];
}

export const EXTRACTION_SECTIONS = [
  { id:'importer_manufacturer', labelAr:'المستورد والشركة المصنعة', labelEn:'Importer & Manufacturer' },
  { id:'shipment_invoice', labelAr:'تفاصيل الشحنة والفواتير', labelEn:'Shipment & Invoice Details' },
  { id:'import_approval', labelAr:'مراجع موافقة الاستيراد', labelEn:'Import Approval References' },
  { id:'products', labelAr:'المنتجات ومعرفاتها', labelEn:'Products & Identifiers' },
  { id:'batches', labelAr:'تفاصيل التشغيلات', labelEn:'Batch/Lot Details' },
  { id:'quantities', labelAr:'الكميات والتغليف', labelEn:'Quantities & Packaging' },
  { id:'dates', labelAr:'تواريخ التصنيع والانتهاء', labelEn:'MFG & Expiry Dates' },
  { id:'origin_coo', labelAr:'بلد المنشأ وشهادة المنشأ', labelEn:'Country of Origin & CoO' },
  { id:'coa_docs', labelAr:'شهادة التحليل والمستندات الداعمة', labelEn:'CoA & Supporting Docs' },
  { id:'shipping_coldchain', labelAr:'الشحن والحاويات وسلسلة التبريد', labelEn:'Shipping, Containers & Cold Chain' },
  { id:'other', labelAr:'معلومات أخرى مستخرجة', labelEn:'Other Extracted Info' },
] as const;

export const FIELD_DEFS: ExtractionFieldDef[] = [
  // Importer & Manufacturer
  { key:'importerName', labelAr:'اسم المستورد/الشركة', labelEn:'Importer/Company Name', section:'importer_manufacturer', dataType:'string', required:true },
  { key:'importerAddress', labelAr:'عنوان المستورد', labelEn:'Importer Address', section:'importer_manufacturer', dataType:'string' },
  { key:'manufacturerName', labelAr:'اسم المصنع', labelEn:'Manufacturer Name', section:'importer_manufacturer', dataType:'string' },
  { key:'manufacturerAddress', labelAr:'عنوان المصنع', labelEn:'Manufacturer Address', section:'importer_manufacturer', dataType:'string' },
  { key:'exporterName', labelAr:'المصدّر/المورّد', labelEn:'Exporter/Supplier', section:'importer_manufacturer', dataType:'string' },
  // Shipment & Invoice
  { key:'shipmentReference', labelAr:'مرجع الشحنة', labelEn:'Shipment Reference', section:'shipment_invoice', dataType:'string' },
  { key:'invoiceNumber', labelAr:'رقم الفاتورة', labelEn:'Invoice Number', section:'shipment_invoice', dataType:'string', patterns:['INV-\\d+'] },
  { key:'invoiceDate', labelAr:'تاريخ الفاتورة', labelEn:'Invoice Date', section:'shipment_invoice', dataType:'date' },
  { key:'importApprovalNumber', labelAr:'رقم موافقة الاستيراد', labelEn:'Import Approval Reference', section:'import_approval', dataType:'string' },
  { key:'importApprovalDate', labelAr:'تاريخ موافقة الاستيراد', labelEn:'Import Approval Date', section:'import_approval', dataType:'date' },
  // Ports & Origin
  { key:'portOfEntry', labelAr:'ميناء الدخول', labelEn:'Port of Entry', section:'shipment_invoice', dataType:'string' },
  { key:'originCountry', labelAr:'بلد المنشأ', labelEn:'Country of Origin', section:'origin_coo', dataType:'string' },
  { key:'destination', labelAr:'الوجهة', labelEn:'Destination', section:'shipment_invoice', dataType:'string' },
  // Product
  { key:'productName', labelAr:'اسم المنتج ووصفه', labelEn:'Product Name & Description', section:'products', dataType:'string' },
  { key:'productRegistrationNumber', labelAr:'رقم تسجيل المنتج', labelEn:'Product Registration No', section:'products', dataType:'string' },
  { key:'dosageForm', labelAr:'الشكل الدوائي', labelEn:'Dosage Form', section:'products', dataType:'string' },
  { key:'strength', labelAr:'التركيز/القوة', labelEn:'Strength', section:'products', dataType:'string' },
  // Batch
  { key:'batchNumber', labelAr:'رقم التشغيلة', labelEn:'Batch/Lot Number', section:'batches', dataType:'string', patterns:['B-\\d+'] },
  { key:'quantity', labelAr:'الكمية', labelEn:'Quantity', section:'quantities', dataType:'number' },
  { key:'unit', labelAr:'الوحدة', labelEn:'Unit', section:'quantities', dataType:'string' },
  { key:'packageCount', labelAr:'عدد الطرود/العبوات', labelEn:'Package Count', section:'quantities', dataType:'number' },
  { key:'packageType', labelAr:'نوع العبوة', labelEn:'Package Type', section:'quantities', dataType:'string' },
  { key:'grossWeight', labelAr:'الوزن القائم', labelEn:'Gross Weight', section:'quantities', dataType:'number' },
  { key:'netWeight', labelAr:'الوزن الصافي', labelEn:'Net Weight', section:'quantities', dataType:'number' },
  // Dates
  { key:'manufacturingDate', labelAr:'تاريخ التصنيع/الإنتاج', labelEn:'Manufacturing Date', section:'dates', dataType:'date' },
  { key:'expiryDate', labelAr:'تاريخ الانتهاء', labelEn:'Expiry Date', section:'dates', dataType:'date' },
  // CoO / CoA / Shipping
  { key:'coaReference', labelAr:'مرجع شهادة التحليل', labelEn:'CoA Reference', section:'coa_docs', dataType:'string' },
  { key:'certificateOfOrigin', labelAr:'تفاصيل شهادة المنشأ', labelEn:'Certificate of Origin Details', section:'origin_coo', dataType:'string' },
  { key:'containerNumber', labelAr:'رقم الحاوية/الشحن', labelEn:'Container/Shipping Details', section:'shipping_coldchain', dataType:'string' },
  { key:'coldChainRef', labelAr:'مرجع تقرير سلسلة التبريد', labelEn:'Cold-chain Report Ref', section:'shipping_coldchain', dataType:'string' },
];

export function getFieldDef(key:string): ExtractionFieldDef | undefined {
  return FIELD_DEFS.find(f=> f.key===key);
}
