import * as XLSX from 'xlsx';

function safeSlug(name: string): string {
  return (name || 'patient').toLowerCase().replace(/[^a-z0-9]+/g, '-');
}

export function exportToExcel(
  memberName: string,
  docs: any[],
  meds: any[],
  labs: any[]
) {
  const wb = XLSX.utils.book_new();

  const reportRows = docs.map((d) => ({
    Date: d.document_date || d.documentDate || d.created_at || '',
    Title: d.title || d.file_name || 'Medical Record',
    Type: d.document_type || d.documentType || 'Report',
    Doctor_or_Lab: d.provider_name || d.doctorName || '',
    Follow_Up_Date: d.follow_up_date || d.followUpDate || '',
    Clinical_Codes: Array.isArray(d.clinical_codes || d.clinicalCodes)
      ? (d.clinical_codes || d.clinicalCodes)
          .map((c: any) => `${c.system}:${c.code} (${c.label})`)
          .join('; ')
      : '',
  }));

  const labRows = labs.map((l) => ({
    Date: l.recorded_at || l.date || '',
    Test_Name: l.test_name || l.testName || l.name || '',
    Value: l.value ?? '',
    Unit: l.unit || '',
    Reference_Range: l.reference_range || l.referenceRange || '',
    Status: l.status || '',
  }));

  const medRows = meds.map((m) => ({
    Medicine: m.name || '',
    Generic_Salt: m.generic_salt || m.genericSalt || '',
    Dosage: m.dosage || '',
    Frequency: m.frequency || '',
    Meal_Timing: m.timing || m.instructions || '',
    Pills_Remaining: m.pills_remaining ?? m.pillsRemaining ?? '',
  }));

  XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(reportRows.length ? reportRows : [{ Info: 'No reports' }]), 'Reports');
  XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(labRows.length ? labRows : [{ Info: 'No lab results' }]), 'Lab_Results');
  XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(medRows.length ? medRows : [{ Info: 'No medications' }]), 'Medications');

  const dateTag = new Date().toISOString().slice(0, 10);
  XLSX.writeFile(wb, `medilog-${safeSlug(memberName)}-${dateTag}.xlsx`);
}

export function exportToStructuredJson(
  memberName: string,
  docs: any[],
  meds: any[],
  labs: any[]
) {
  const payload = {
    exportedAt: new Date().toISOString(),
    source: 'MediLog 2.0',
    patientProfile: memberName,
    disclaimer: 'Reference export only. Verify clinical values with a qualified physician.',
    counts: { reports: docs.length, labResults: labs.length, medications: meds.length },
    reports: docs,
    labResults: labs,
    medications: meds,
  };

  const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `medilog-${safeSlug(memberName)}-${new Date().toISOString().slice(0, 10)}.json`;
  a.click();
  URL.revokeObjectURL(url);
}
