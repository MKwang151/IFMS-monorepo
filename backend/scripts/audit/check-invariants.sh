#!/bin/bash
# Chạy toàn bộ bất biến sổ cái; in số vi phạm của từng mục; exit 1 nếu có vi phạm.
DIR="$(cd "$(dirname "$0")" && pwd)"
# DB đích: PGDATABASE (hoặc DB_NAME), mặc định IFMSdb. Host/port: PGHOST/PGPORT.
export PGPASSWORD="${PGPASSWORD:-${DB_PASSWORD:-IFMS}}"
DB_NAME="${PGDATABASE:-${DB_NAME:-IFMSdb}}"
echo "DB=$DB_NAME"
OUT=$(psql -h "${PGHOST:-localhost}" -p "${PGPORT:-5432}" -U "${PGUSER:-${DB_USERNAME:-IFMSadmin}}" -d "$DB_NAME" -X -q -A -F' | ' -f "$DIR/invariants.sql" 2>&1)
echo "$OUT"
# Mỗi mục in header "== ..." rồi tên cột; vi phạm là các dòng dữ liệu sau tên cột
VIOL=$(echo "$OUT" | awk '/^== /{h=1;next} h==1{h=2;next} h==2 && NF>0 {c++} END{print c+0}')
echo "TONG_VI_PHAM=$VIOL"
[ "$VIOL" = "0" ]
