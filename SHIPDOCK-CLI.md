# ShipDock CLI 使用说明

本项目尚无 release。准备好素材及真实应用标识后，按下面的结构创建发布目录。

## 发布目录

~~~text
release/
├── shipdock.json
├── ios/
│   ├── metadata/zh-Hans/
│   │   ├── name.txt
│   │   ├── description.txt
│   │   ├── subtitle.txt
│   │   └── keywords.txt
│   └── screenshots/zh-Hans/
│       ├── 01_home.png
│       └── 02_detail.png
└── android/
    ├── metadata/zh-CN/
    │   ├── title.txt
    │   ├── short_description.txt
    │   └── full_description.txt
    └── screenshots/zh-CN/
~~~

只创建实际使用的平台。目录由商店决定，目标名称在 shipdock.json 中定义。单目标自动选择，多目标使用 --target。默认范围为 metadata，Apple 还支持 screenshots 和 all。Google Play 目前只上传文案，android/screenshots 会给出忽略警告。

## 目标配置示例

将示例中的应用标识和版本替换成真实值。已有 release 已保留当前应用与版本，示例供新增目标参考。

~~~json
{
  "schemaVersion": 1,
  "targets": {
    "ios": {
      "store": "app-store",
      "bundleIdentifier": "com.example.app",
      "appVersion": "1.0"
    },
    "android": {
      "store": "google-play",
      "packageName": "com.example.app"
    }
  }
}
~~~

Apple 使用 Deliver 字段名及 zh-Hans、en-US、ja 等语言代码。Google 使用 title.txt、short_description.txt、full_description.txt 及 zh-CN、en-US、ja-JP 等语言代码。文本使用 UTF-8，Apple 截图使用符合设备尺寸要求的 PNG/JPEG，自然文件名排序。

## 校验与计划

从项目根目录运行，素材目录为 "$PWD/release"。只有一个目标时可以省略 --target。

~~~bash
/Users/jingjun/Desktop/Github/shipdock/.build/release/shipdock doctor "$PWD/release" --target ios --format json
/Users/jingjun/Desktop/Github/shipdock/.build/release/shipdock validate "$PWD/release" --target ios --format json
/Users/jingjun/Desktop/Github/shipdock/.build/release/shipdock plan "$PWD/release" --target ios --format json
/Users/jingjun/Desktop/Github/shipdock/.build/release/shipdock plan "$PWD/release" --target ios --scope screenshots --format json
~~~

plan 展示最终文案、实际来源、文件哈希和计划 ID。迁移或修改素材后重新生成计划。manifest 的 path 是暂存路径，sourcePath 是源文件路径，GUI 使用 sourcePath ?? path 定位文件。

## Apple 凭证与同步

凭证 JSON 使用 key_id、issuer_id 和指向 .p8 的 key_path。相对 key_path 以凭证 JSON 所在目录为基准。凭证和私钥存放在发布目录和 Git 仓库之外。

~~~bash
/Users/jingjun/Desktop/Github/shipdock/.build/release/shipdock doctor \
  --credentials "/Users/jingjun/Documents/AppStoreConnectApikey/app_store_connect.json" \
  --format json
~~~

同步文案

~~~bash
/Users/jingjun/Desktop/Github/shipdock/.build/release/shipdock sync "$PWD/release" \
  --target ios \
  --credentials "/Users/jingjun/Documents/AppStoreConnectApikey/app_store_connect.json" \
  --scope metadata --format json
~~~

同步截图，需先准备好截图素材

~~~bash
/Users/jingjun/Desktop/Github/shipdock/.build/release/shipdock sync "$PWD/release" \
  --target ios \
  --credentials "/Users/jingjun/Documents/AppStoreConnectApikey/app_store_connect.json" \
  --scope screenshots --format json
~~~

在交互式终端执行。核对目标、版本、文件和计划 ID 后输入 sync，Fastlane 准备完毕后输入 upload。Apple 要求匹配的 Prepare for Submission 版本，文案同步要求审核附件为空，截图同步要求已有截图完成处理。本机需要 Fastlane 2.237.0。

## 本机凭证绑定

注册并绑定一次后可省略 --credentials。这里保存文件引用和目标绑定。

~~~bash
/Users/jingjun/Desktop/Github/shipdock/.build/release/shipdock credentials add apple-team --file "/Users/jingjun/Documents/AppStoreConnectApikey/app_store_connect.json"
/Users/jingjun/Desktop/Github/shipdock/.build/release/shipdock credentials bind apple-team "$PWD/release" --target ios
/Users/jingjun/Desktop/Github/shipdock/.build/release/shipdock sync "$PWD/release" --target ios
~~~

本机注册表位于 ~/.config/shipdock/profiles.json。项目移动、目标改名或应用标识变更后重新绑定，--credentials 可临时覆盖绑定。

## Google Play 文案

项目已配置 android 目标并准备好文案后使用。服务账号 JSON 应存放在发布目录外。

~~~bash
/Users/jingjun/Desktop/Github/shipdock/.build/release/shipdock credentials add google-team --file "<google-service-account-json>"
/Users/jingjun/Desktop/Github/shipdock/.build/release/shipdock credentials bind google-team "$PWD/release" --target android
/Users/jingjun/Desktop/Github/shipdock/.build/release/shipdock plan "$PWD/release" --target android --format json
/Users/jingjun/Desktop/Github/shipdock/.build/release/shipdock sync "$PWD/release" --target android --format json
~~~

Google 同步需输入 sync，商店详情页跨轨道共享。提交使用 changes_not_sent_for_review=true，并关闭自动参数回退重试。

## 结果与迁移

JSON stdout 返回单个带 schemaVersion 的对象，确认提示和过程状态写 stderr。退出码 0 表示成功，2 表示参数、素材或计划问题，3 表示环境不可用，4 表示凭证、权限或缺少交互终端，5 表示远端预检或明确失败，6 表示结果未知，130 表示上传前取消。失败或未知后核对商店再决定是否重试。

新 ios/ 或 android/ 存在时只读取对应平台目录，缺少时兼容旧路径。新项目直接采用平台目录。

完整目录规则见 [平台素材目录](/Users/jingjun/Desktop/Github/shipdock/docs/platform-layout.md)，凭证和目标规则见 [目标与凭证](/Users/jingjun/Desktop/Github/shipdock/docs/targets-and-credentials.md)。
