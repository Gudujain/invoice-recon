import { Link } from "react-router-dom";

function NotFoundPage() {
    return (
        <div>
            <h1>404 - Page Not Found</h1>

            <p>The requested page does not exist.</p>

            <Link to="/dashboard">
                Back to Dashboard
            </Link>
        </div>
    );
}

export default NotFoundPage;