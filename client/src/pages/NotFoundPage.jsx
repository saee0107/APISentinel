import { Link } from "react-router-dom";
import { ArrowLeft, CircleHelp } from "lucide-react";
import { EmptyState } from "../components/ui";

export default function NotFoundPage() {
  return <section className="panel not-found-panel"><EmptyState icon={CircleHelp} title="Page not found" description="The route you’re looking for isn’t part of this workspace." action={<Link className="button button-secondary" to="/"><ArrowLeft size={15} /> Back to overview</Link>} /></section>;
}
