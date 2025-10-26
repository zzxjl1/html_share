cd server
lsof -ti:8000 | xargs kill -9 2>/dev/null || echo "No process on port 8000"
python3 ./main.py