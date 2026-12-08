import { DashboardEntry } from "@/components/DashboardEntry";
import { FormativeAssessmentEntry } from "@/components/FormativeAssessmentEntry";

export function AssessmentAddRecordMenu() {
  return <div className="assessment-add-actions"><DashboardEntry kind="assessment" /><FormativeAssessmentEntry /></div>;
}
