@echo off
cd /d "%~dp0"
node -e "const { store } = require('./server/store'); const { HuaweiClient } = require('./server/huaweiClient'); const { emergencyRestoreAll } = require('./server/smartFeatures'); emergencyRestoreAll({ huawei: new HuaweiClient(store), store, resetBandsToFactory: false, restorePcNetwork: true }).then(r => console.log(JSON.stringify(r, null, 2)));"
exit /b
