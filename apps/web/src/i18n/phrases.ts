import type { Language } from "../lib/format";

type PhraseMap = Record<string, string>;

const fr: PhraseMap = {
  CRM: "CRM", Customers: "Clients", Customer: "Client", Inventory: "Inventaire", Sales: "Ventes", Accounting: "Comptabilité",
  Employees: "Employés", Reports: "Rapports", Workflows: "Flux de travail", Admin: "Administration", "AI Insights": "Analyses IA",
  Email: "E-mail", Status: "Statut", Actions: "Actions", Lifetime: "Valeur à vie", Pipeline: "Pipeline",
  "Add Lead": "Ajouter une piste", "Add lead": "Ajouter la piste", "No customer": "Aucun client", "Follow-up Queue": "File de suivi",
  "Schedule Follow-up": "Planifier un suivi", "Save follow-up": "Enregistrer le suivi", "Follow-up": "Suivi", Call: "Appel", Meeting: "Réunion",
  "Product Catalog": "Catalogue de produits", SKU: "UGS", Product: "Produit", Category: "Catégorie", Stock: "Stock", Price: "Prix",
  "No supplier": "Aucun fournisseur", "Update product": "Mettre à jour le produit", "Save product": "Enregistrer le produit",
  "Warehouse Balances": "Soldes des entrepôts", "Create Warehouse": "Créer un entrepôt", "Save warehouse": "Enregistrer l'entrepôt",
  Suppliers: "Fournisseurs", "Create supplier": "Créer le fournisseur", "Create Purchase Order": "Créer un bon de commande",
  "Create purchase order": "Créer le bon de commande", "Transfer Stock": "Transférer le stock", "Transfer stock": "Transférer le stock",
  "Purchase Orders": "Bons de commande", "Stock Transfer History": "Historique des transferts", "Receive all": "Tout recevoir",
  "Create Sales Order": "Créer une commande", "Create order": "Créer la commande", "Create Direct Invoice": "Créer une facture directe",
  "Create invoice": "Créer la facture", Orders: "Commandes", Invoices: "Factures", Invoice: "Facture", "Record Payment": "Enregistrer un paiement",
  "Record payment": "Enregistrer le paiement", "Store PDF": "Archiver le PDF",
  Revenue: "Revenus", Expenses: "Dépenses", "Profit/Loss": "Bénéfice/Perte", Receivable: "Créances", "Expense Mix": "Répartition des dépenses",
  "Recent Expenses": "Dépenses récentes", "Trial Balance": "Balance de vérification", Account: "Compte", Type: "Type", Debit: "Débit",
  Credit: "Crédit", Totals: "Totaux", "Create Account": "Créer un compte", "Save account": "Enregistrer le compte",
  "Post Journal Entry": "Passer une écriture", "Post entry": "Valider l'écriture",
  "Employee Directory": "Annuaire des employés", Employee: "Employé", Department: "Département", Salary: "Salaire", Score: "Score",
  "Update employee": "Mettre à jour l'employé", "Save employee": "Enregistrer l'employé", "Record Attendance": "Saisir la présence",
  "Save attendance": "Enregistrer la présence", "Performance Review": "Évaluation de performance", "Save review": "Enregistrer l'évaluation",
  "Payroll Runs": "Exécutions de paie", "Run payroll": "Lancer la paie",
  "Generate insights": "Générer des analyses", "Insight History": "Historique des analyses", "AI Governance": "Gouvernance IA",
  "Save policy": "Enregistrer la politique", Requests: "Demandes", Tokens: "Jetons", Cost: "Coût", "Prompt Audit": "Audit des prompts",
  "Approval Queue": "File d'approbation", Request: "Demander", "Generate Report": "Générer un rapport", "Generate report": "Générer le rapport",
  "Create Workflow": "Créer un flux", "Create workflow": "Créer le flux", Run: "Exécuter", Pause: "Suspendre", Activate: "Activer",
  "Export data": "Exporter les données", Users: "Utilisateurs", Subscription: "Abonnement", "AI usage": "Utilisation IA",
  "System Telemetry": "Télémétrie système", Database: "Base de données", "Error rate": "Taux d'erreur", "P95 latency": "Latence P95",
  Billing: "Facturation", Provider: "Fournisseur", Failures: "Échecs", "Enterprise Security": "Sécurité d'entreprise",
  "Organization Settings": "Paramètres de l'organisation", "Save settings": "Enregistrer les paramètres", Team: "Équipe",
  "Invite User": "Inviter un utilisateur", "Send invitation": "Envoyer l'invitation", "Secure Upload": "Téléversement sécurisé",
  "Upload file": "Téléverser le fichier", Roles: "Rôles", "Create role": "Créer le rôle", "Active Sessions": "Sessions actives",
  Revoke: "Révoquer", "Audit Log": "Journal d'audit", "Invitation Management": "Gestion des invitations", "Data Exports": "Exports de données",
  "File Assets": "Fichiers", File: "Fichier", Size: "Taille", Uploaded: "Téléversé", "Last login": "Dernière connexion",
  Loading: "Chargement", "Could not load this section": "Impossible de charger cette section", "Cancel edit": "Annuler la modification"
};

const es: PhraseMap = {
  CRM: "CRM", Customers: "Clientes", Customer: "Cliente", Inventory: "Inventario", Sales: "Ventas", Accounting: "Contabilidad",
  Employees: "Empleados", Reports: "Informes", Workflows: "Flujos de trabajo", Admin: "Administración", "AI Insights": "Información de IA",
  Email: "Correo", Status: "Estado", Actions: "Acciones", Lifetime: "Valor histórico", Pipeline: "Oportunidades",
  "Add Lead": "Añadir oportunidad", "Add lead": "Añadir oportunidad", "No customer": "Sin cliente", "Follow-up Queue": "Cola de seguimiento",
  "Schedule Follow-up": "Programar seguimiento", "Save follow-up": "Guardar seguimiento", "Follow-up": "Seguimiento", Call: "Llamada", Meeting: "Reunión",
  "Product Catalog": "Catálogo de productos", SKU: "SKU", Product: "Producto", Category: "Categoría", Stock: "Existencias", Price: "Precio",
  "No supplier": "Sin proveedor", "Update product": "Actualizar producto", "Save product": "Guardar producto",
  "Warehouse Balances": "Existencias por almacén", "Create Warehouse": "Crear almacén", "Save warehouse": "Guardar almacén",
  Suppliers: "Proveedores", "Create supplier": "Crear proveedor", "Create Purchase Order": "Crear orden de compra",
  "Create purchase order": "Crear orden de compra", "Transfer Stock": "Transferir existencias", "Transfer stock": "Transferir existencias",
  "Purchase Orders": "Órdenes de compra", "Stock Transfer History": "Historial de transferencias", "Receive all": "Recibir todo",
  "Create Sales Order": "Crear pedido de venta", "Create order": "Crear pedido", "Create Direct Invoice": "Crear factura directa",
  "Create invoice": "Crear factura", Orders: "Pedidos", Invoices: "Facturas", Invoice: "Factura", "Record Payment": "Registrar pago",
  "Record payment": "Registrar pago", "Store PDF": "Guardar PDF",
  Revenue: "Ingresos", Expenses: "Gastos", "Profit/Loss": "Ganancias/Pérdidas", Receivable: "Por cobrar", "Expense Mix": "Distribución de gastos",
  "Recent Expenses": "Gastos recientes", "Trial Balance": "Balance de comprobación", Account: "Cuenta", Type: "Tipo", Debit: "Debe",
  Credit: "Haber", Totals: "Totales", "Create Account": "Crear cuenta", "Save account": "Guardar cuenta",
  "Post Journal Entry": "Registrar asiento", "Post entry": "Registrar asiento",
  "Employee Directory": "Directorio de empleados", Employee: "Empleado", Department: "Departamento", Salary: "Salario", Score: "Puntuación",
  "Update employee": "Actualizar empleado", "Save employee": "Guardar empleado", "Record Attendance": "Registrar asistencia",
  "Save attendance": "Guardar asistencia", "Performance Review": "Evaluación de desempeño", "Save review": "Guardar evaluación",
  "Payroll Runs": "Ejecuciones de nómina", "Run payroll": "Ejecutar nómina",
  "Generate insights": "Generar información", "Insight History": "Historial de información", "AI Governance": "Gobernanza de IA",
  "Save policy": "Guardar política", Requests: "Solicitudes", Tokens: "Tokens", Cost: "Coste", "Prompt Audit": "Auditoría de prompts",
  "Approval Queue": "Cola de aprobación", Request: "Solicitar", "Generate Report": "Generar informe", "Generate report": "Generar informe",
  "Create Workflow": "Crear flujo de trabajo", "Create workflow": "Crear flujo de trabajo", Run: "Ejecutar", Pause: "Pausar", Activate: "Activar",
  "Export data": "Exportar datos", Users: "Usuarios", Subscription: "Suscripción", "AI usage": "Uso de IA",
  "System Telemetry": "Telemetría del sistema", Database: "Base de datos", "Error rate": "Tasa de errores", "P95 latency": "Latencia P95",
  Billing: "Facturación", Provider: "Proveedor", Failures: "Fallos", "Enterprise Security": "Seguridad empresarial",
  "Organization Settings": "Configuración de organización", "Save settings": "Guardar configuración", Team: "Equipo",
  "Invite User": "Invitar usuario", "Send invitation": "Enviar invitación", "Secure Upload": "Carga segura", "Upload file": "Subir archivo",
  Roles: "Roles", "Create role": "Crear rol", "Active Sessions": "Sesiones activas", Revoke: "Revocar", "Audit Log": "Registro de auditoría",
  "Invitation Management": "Gestión de invitaciones", "Data Exports": "Exportaciones de datos", "File Assets": "Archivos",
  File: "Archivo", Size: "Tamaño", Uploaded: "Subido", "Last login": "Último acceso", Loading: "Cargando",
  "Could not load this section": "No se pudo cargar esta sección", "Cancel edit": "Cancelar edición"
};

const ar: PhraseMap = {
  CRM: "إدارة العملاء", Customers: "العملاء", Customer: "العميل", Inventory: "المخزون", Sales: "المبيعات", Accounting: "المحاسبة",
  Employees: "الموظفون", Reports: "التقارير", Workflows: "سير العمل", Admin: "الإدارة", "AI Insights": "رؤى الذكاء الاصطناعي",
  Email: "البريد الإلكتروني", Status: "الحالة", Actions: "الإجراءات", Lifetime: "القيمة الدائمة", Pipeline: "خط المبيعات",
  "Add Lead": "إضافة فرصة", "Add lead": "إضافة الفرصة", "No customer": "بدون عميل", "Follow-up Queue": "قائمة المتابعة",
  "Schedule Follow-up": "جدولة متابعة", "Save follow-up": "حفظ المتابعة", "Follow-up": "متابعة", Call: "مكالمة", Meeting: "اجتماع",
  "Product Catalog": "دليل المنتجات", SKU: "رمز المنتج", Product: "المنتج", Category: "الفئة", Stock: "المخزون", Price: "السعر",
  "No supplier": "بدون مورد", "Update product": "تحديث المنتج", "Save product": "حفظ المنتج", "Warehouse Balances": "أرصدة المستودعات",
  "Create Warehouse": "إنشاء مستودع", "Save warehouse": "حفظ المستودع", Suppliers: "الموردون", "Create supplier": "إنشاء مورد",
  "Create Purchase Order": "إنشاء أمر شراء", "Create purchase order": "إنشاء أمر الشراء", "Transfer Stock": "نقل المخزون",
  "Transfer stock": "نقل المخزون", "Purchase Orders": "أوامر الشراء", "Stock Transfer History": "سجل نقل المخزون", "Receive all": "استلام الكل",
  "Create Sales Order": "إنشاء طلب بيع", "Create order": "إنشاء الطلب", "Create Direct Invoice": "إنشاء فاتورة مباشرة",
  "Create invoice": "إنشاء الفاتورة", Orders: "الطلبات", Invoices: "الفواتير", Invoice: "فاتورة", "Record Payment": "تسجيل دفعة",
  "Record payment": "تسجيل الدفعة", "Store PDF": "حفظ PDF", Revenue: "الإيرادات", Expenses: "المصروفات",
  "Profit/Loss": "الربح/الخسارة", Receivable: "المستحقات", "Expense Mix": "توزيع المصروفات", "Recent Expenses": "المصروفات الأخيرة",
  "Trial Balance": "ميزان المراجعة", Account: "الحساب", Type: "النوع", Debit: "مدين", Credit: "دائن", Totals: "الإجماليات",
  "Create Account": "إنشاء حساب", "Save account": "حفظ الحساب", "Post Journal Entry": "ترحيل قيد يومية", "Post entry": "ترحيل القيد",
  "Employee Directory": "دليل الموظفين", Employee: "الموظف", Department: "القسم", Salary: "الراتب", Score: "التقييم",
  "Update employee": "تحديث الموظف", "Save employee": "حفظ الموظف", "Record Attendance": "تسجيل الحضور",
  "Save attendance": "حفظ الحضور", "Performance Review": "مراجعة الأداء", "Save review": "حفظ المراجعة",
  "Payroll Runs": "عمليات الرواتب", "Run payroll": "تشغيل الرواتب", "Generate insights": "إنشاء الرؤى", "Insight History": "سجل الرؤى",
  "AI Governance": "حوكمة الذكاء الاصطناعي", "Save policy": "حفظ السياسة", Requests: "الطلبات", Tokens: "الرموز", Cost: "التكلفة",
  "Prompt Audit": "تدقيق الأوامر", "Approval Queue": "قائمة الموافقات", Request: "طلب", "Generate Report": "إنشاء تقرير",
  "Generate report": "إنشاء التقرير", "Create Workflow": "إنشاء سير عمل", "Create workflow": "إنشاء سير العمل", Run: "تشغيل",
  Pause: "إيقاف مؤقت", Activate: "تفعيل", "Export data": "تصدير البيانات", Users: "المستخدمون", Subscription: "الاشتراك",
  "AI usage": "استخدام الذكاء الاصطناعي", "System Telemetry": "مراقبة النظام", Database: "قاعدة البيانات", "Error rate": "معدل الأخطاء",
  "P95 latency": "زمن استجابة P95", Billing: "الفوترة", Provider: "المزود", Failures: "الإخفاقات", "Enterprise Security": "أمان المؤسسة",
  "Organization Settings": "إعدادات المؤسسة", "Save settings": "حفظ الإعدادات", Team: "الفريق", "Invite User": "دعوة مستخدم",
  "Send invitation": "إرسال الدعوة", "Secure Upload": "رفع آمن", "Upload file": "رفع الملف", Roles: "الأدوار",
  "Create role": "إنشاء دور", "Active Sessions": "الجلسات النشطة", Revoke: "إلغاء", "Audit Log": "سجل التدقيق",
  "Invitation Management": "إدارة الدعوات", "Data Exports": "تصدير البيانات", "File Assets": "الملفات", File: "الملف",
  Size: "الحجم", Uploaded: "تاريخ الرفع", "Last login": "آخر تسجيل دخول", Loading: "جارٍ التحميل",
  "Could not load this section": "تعذر تحميل هذا القسم", "Cancel edit": "إلغاء التعديل"
};

export const phraseCatalogs: Record<Language, PhraseMap> = { en: {}, fr, ar, es };

export function translatePhrase(value: string, language: Language) {
  const source = Object.values(phraseCatalogs).reduce<string | undefined>((match, catalog) => {
    if (match) return match;
    return Object.entries(catalog).find(([, translated]) => translated === value)?.[0];
  }, undefined) ?? value;
  return phraseCatalogs[language][source] ?? source;
}
