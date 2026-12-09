from flask import Flask, jsonify
from flask_cors import CORS

# 1. Create the Flask application instance
app = Flask(__name__)

# 2. Allow requests from our React frontend (which will run on a different port)
CORS(app)


# 3. A simple health-check endpoint to verify the backend is alive
@app.route("/api/health", methods=["GET"])
def health_check():
    return jsonify({
        "status": "ok",
        "project": "DataLens",
        "message": "Flask backend is running!",
    })


if __name__ == "__main__":
    # Run the development server on port 5000
    app.run(host="127.0.0.1", port=5000, debug=True)
