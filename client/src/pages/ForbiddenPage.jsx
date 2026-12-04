import { Link } from "react-router-dom";

function ForbiddenPage() {
    return (
        <div>
            <h1>403 - Forbidden</h1>

            <p>
                You do not have permission
                to access this page.
            </p>

            <Link to="/dashboard">
                Back to Dashboard
            </Link>
        </div>
    );
}

export default ForbiddenPage;