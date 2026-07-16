import "dotenv/config";
import { pathToFileURL } from "node:url";

import prisma from "@/config/prisma.js";
import { buildKnowledgeChunks } from "@/modules/knowledge/service/knowledge.ingest.js";

const KNOWLEDGE_ARTICLES = [
  {
    slug: "website-mua-hang-co-ban",
    title: "Hướng dẫn mua hàng trên website Roborock",
    category: "WEBSITE_HELP",
    status: "PUBLISHED",
    summary: "Các bước chọn sản phẩm, thêm giỏ, thanh toán và theo dõi đơn hàng.",
    content: `
Bạn có thể mua hàng trên website Roborock theo 4 bước chính.

Bước 1: Tìm sản phẩm phù hợp bằng thanh tìm kiếm, trang danh mục hoặc chatbot tư vấn.

Bước 2: Xem chi tiết sản phẩm, kiểm tra tính năng, thông số, giá bán online và phiên bản màu nếu có.

Bước 3: Thêm sản phẩm vào giỏ hàng, kiểm tra số lượng, địa chỉ nhận hàng và phương thức thanh toán.

Bước 4: Xác nhận đơn hàng. Sau khi đặt thành công, bạn có thể theo dõi lịch sử đơn hàng trong tài khoản đã đăng nhập.

Nếu bạn cần tư vấn chọn model, chatbot có thể hỗ trợ theo diện tích nhà, nhu cầu lau nhà, thú cưng hoặc mức ngân sách.
    `,
  },
  {
    slug: "faq-thanh-toan",
    title: "Các hình thức thanh toán trên website Roborock",
    category: "PAYMENT",
    status: "PUBLISHED",
    summary: "Thông tin cơ bản về COD, chuyển khoản và cổng thanh toán online.",
    content: `
Website Roborock hỗ trợ các phương thức thanh toán tùy theo cấu hình đang mở trên hệ thống.

Các hình thức thường gặp gồm COD, chuyển khoản ngân hàng và cổng thanh toán online.

Nếu đơn hàng chưa hoàn tất thanh toán online, bạn nên kiểm tra lại trạng thái giao dịch trước khi đặt lại để tránh tạo trùng đơn.

Với các vấn đề liên quan đến thanh toán, khách hàng nên cung cấp mã đơn hoặc thời gian giao dịch gần đúng để được hỗ trợ nhanh hơn.
    `,
  },
  {
    slug: "faq-van-chuyen",
    title: "Chính sách giao hàng cơ bản",
    category: "SHIPPING",
    status: "PUBLISHED",
    summary: "Mô tả phạm vi giao hàng và lưu ý về thời gian xử lý.",
    content: `
Thời gian giao hàng phụ thuộc vào khu vực nhận hàng, trạng thái xác nhận đơn và đơn vị vận chuyển.

Sau khi đơn được xác nhận, hệ thống sẽ chuyển sang bước chuẩn bị và bàn giao vận chuyển.

Phí giao hàng có thể thay đổi theo địa chỉ nhận hàng và chương trình áp dụng tại thời điểm đặt đơn.

Nếu cần kiểm tra tiến độ giao hàng thực tế, chatbot phải dùng dữ liệu đơn hàng realtime thay vì suy đoán từ knowledge base.
    `,
  },
  {
    slug: "faq-bao-hanh",
    title: "Chính sách bảo hành cơ bản của Roborock",
    category: "WARRANTY",
    status: "PUBLISHED",
    summary: "Thông tin tổng quan về điều kiện và phạm vi bảo hành.",
    content: `
Chính sách bảo hành áp dụng theo từng dòng sản phẩm và tình trạng cụ thể sau kiểm tra.

Để kiểm tra bảo hành chính xác cho một thiết bị cụ thể, cần có thông tin đơn hàng, sản phẩm và tình trạng lỗi.

Chatbot không được tự suy đoán kết quả bảo hành nếu chưa có dữ liệu thực từ đơn hàng hoặc ticket service.

Nếu khách chưa nhớ mã đơn, có thể hỗ trợ theo thời gian mua gần đúng, tên sản phẩm hoặc số điện thoại đặt hàng.
    `,
  },
  {
    slug: "faq-doi-tra",
    title: "Chính sách đổi trả và hoàn tiền",
    category: "RETURN_POLICY",
    status: "PUBLISHED",
    summary: "Thông tin tham khảo về yêu cầu đổi trả.",
    content: `
Yêu cầu đổi trả cần được đánh giá theo điều kiện đơn hàng, thời gian nhận hàng và trạng thái sản phẩm thực tế.

Khi khách hàng hỏi về đổi trả, chatbot nên giải thích quy trình chung và hướng dẫn chuẩn bị thông tin đơn hàng.

Nếu cần xử lý thực tế, chatbot nên chuyển sang luồng tạo ticket hỗ trợ để đội ngũ service tiếp nhận.
    `,
  },
  {
    slug: "faq-tra-cuu-don-hang",
    title: "Hướng dẫn kiểm tra đơn hàng",
    category: "ORDER_GUIDE",
    status: "PUBLISHED",
    summary: "Cách kiểm tra đơn bằng tài khoản, mã đơn hoặc dữ liệu hỗ trợ khác.",
    content: `
Người dùng đã đăng nhập có thể xem đơn hàng gần đây trong tài khoản của mình.

Nếu chưa đăng nhập hoặc không nhớ mã đơn, khách có thể cung cấp thời gian mua gần đúng, tên sản phẩm hoặc số điện thoại đặt hàng để được hỗ trợ tra cứu.

Chatbot không được tự bịa trạng thái đơn hàng nếu chưa gọi dữ liệu nội bộ.
    `,
  },
  {
    slug: "faq-tu-van-san-pham",
    title: "Nguyên tắc tư vấn chọn robot hút bụi",
    category: "PRODUCT_GUIDE",
    status: "PUBLISHED",
    summary: "Các yếu tố chính khi gợi ý sản phẩm cho khách hàng.",
    content: `
Khi tư vấn sản phẩm, cần ưu tiên các yếu tố như diện tích nhà, số tầng, nhu cầu lau nhà, có thú cưng hay không và mức ngân sách.

Nếu khách hàng chưa nêu rõ nhu cầu, chatbot nên hỏi thêm thay vì chốt model quá sớm.

Khi có dữ liệu sản phẩm từ hệ thống, chatbot có thể tóm tắt điểm nổi bật, nhưng không nên bịa tính năng không có trong catalog.
    `,
  },
  {
    slug: "faq-so-sanh-san-pham",
    title: "Nguyên tắc so sánh sản phẩm Roborock",
    category: "PRODUCT_COMPARISON",
    status: "PUBLISHED",
    summary: "Cách so sánh model theo tính năng và nhu cầu sử dụng.",
    content: `
Khi so sánh sản phẩm, nên đối chiếu cùng nhóm thông tin: công suất, khả năng lau, dock đi kèm, khả năng né vật cản và đối tượng sử dụng phù hợp.

Nếu khách chưa nêu hai model cụ thể, chatbot nên hỏi thêm hoặc gợi ý các model phù hợp theo nhu cầu trước.

Giá hiện tại và tồn kho phải lấy từ dữ liệu realtime nếu người dùng hỏi thông tin đang thay đổi.
    `,
  },
  {
    slug: "faq-khac-phuc-su-co-co-ban",
    title: "Xử lý sự cố cơ bản cho robot và dock",
    category: "TROUBLESHOOTING",
    status: "PUBLISHED",
    summary: "Các bước xác minh cơ bản trước khi tạo ticket kỹ thuật.",
    content: `
Với lỗi kỹ thuật, chatbot nên hỏi rõ thiết bị nào đang gặp vấn đề: robot, dock hay phụ kiện.

Sau đó cần hỏi thêm mô tả lỗi cụ thể, thời gian mua gần đúng và thông tin đơn hàng nếu có.

Nếu khách có ảnh hoặc video minh họa thì nên khuyến khích đính kèm để service kiểm tra nhanh hơn.
    `,
  },
  {
    slug: "faq-cau-hoi-thuong-gap",
    title: "Câu hỏi thường gặp về Roborock ecommerce",
    category: "FAQ",
    status: "PUBLISHED",
    summary: "Tập hợp câu hỏi chung về sản phẩm, website và hỗ trợ sau bán.",
    content: `
Chatbot Roborock có thể hỗ trợ các nhóm câu hỏi chính: tư vấn sản phẩm, so sánh model, hướng dẫn mua hàng, chính sách, đơn hàng, bảo hành, lỗi máy và tạo ticket.

Nếu câu hỏi cần dữ liệu realtime như đơn hàng, giá hoặc tồn kho, chatbot phải dùng dữ liệu nội bộ thay vì chỉ dựa vào knowledge base.

Nếu knowledge base chưa có thông tin phù hợp, chatbot cần nói rõ chưa có dữ liệu thay vì tự suy đoán.
    `,
  },
  {
    slug: "website-tai-khoan-va-dang-nhap",
    title: "Tài khoản khách hàng và đăng nhập",
    category: "WEBSITE_HELP",
    status: "PUBLISHED",
    summary: "Hướng dẫn đăng ký, đăng nhập, khôi phục mật khẩu và sử dụng các chức năng cần xác thực.",
    tags: ["tài khoản", "đăng nhập", "đăng ký", "mật khẩu"],
    metadata: { routes: ["/login", "/register", "/forgot-password", "/profile"] },
    content: `
Khách hàng có thể đăng ký tài khoản bằng thông tin cá nhân hoặc đăng nhập bằng phương thức được website hỗ trợ. Nếu quên mật khẩu, hãy dùng chức năng Quên mật khẩu và làm theo hướng dẫn xác minh.

Các chức năng như xem đơn hàng của chính mình, theo dõi hồ sơ hỗ trợ, tạo yêu cầu bảo hành và lưu địa chỉ giao hàng yêu cầu khách hàng đăng nhập.

Nếu khách bắt đầu khai báo khiếu nại hoặc bảo hành trước khi đăng nhập, website có thể lưu tạm tiến trình trên cùng trình duyệt. Sau khi đăng nhập thành công, khách được đưa trở lại luồng hỗ trợ và tiếp tục từ dữ liệu đã chọn; chatbot không nên bắt chọn lại nếu dữ liệu tạm vẫn còn hợp lệ.

Chatbot không được yêu cầu khách cung cấp mật khẩu, mã OTP, refresh token hoặc thông tin bí mật trong hội thoại.
    `,
  },
  {
    slug: "website-khu-vuc-ho-tro",
    title: "Cách sử dụng khu vực Hỗ trợ",
    category: "WEBSITE_HELP",
    status: "PUBLISHED",
    summary: "Giải thích hai luồng Khiếu nại và Bảo hành trên menu Hỗ trợ.",
    tags: ["hỗ trợ", "khiếu nại", "bảo hành", "chatbot"],
    metadata: { routes: ["/support", "/support/complaint", "/support/warranty", "/support/after-sales"] },
    content: `
Menu Hỗ trợ trên website gồm hai hướng xử lý chính là Khiếu nại và Bảo hành.

Khiếu nại dành cho phản ánh về giao hàng, thanh toán hoặc hoàn tiền, trải nghiệm phục vụ và các vấn đề khác. Không phải mọi khiếu nại đều liên quan đến đơn hàng; chatbot chỉ yêu cầu chọn đơn khi việc xác minh thực sự cần dữ liệu đơn hàng.

Bảo hành dành cho thiết bị cần kiểm tra tình trạng bảo hành và tiếp nhận kỹ thuật. Chatbot hướng dẫn chọn đơn, chọn sản phẩm, mô tả lỗi, cung cấp ảnh hoặc video nếu có và chọn phương thức giao thiết bị.

Các trang Hỗ trợ hiển thị chính sách tổng quan. Kết luận kỹ thuật và quyết định xử lý cuối cùng chỉ được đưa ra sau khi nhân viên có thẩm quyền kiểm tra hồ sơ hoặc thiết bị thực tế.
    `,
  },
  {
    slug: "quy-trinh-khieu-nai-khach-hang",
    title: "Quy trình gửi và theo dõi khiếu nại",
    category: "FAQ",
    status: "PUBLISHED",
    summary: "Thông tin chatbot cần thu thập và nguyên tắc tạo ticket khiếu nại.",
    tags: ["khiếu nại", "phản ánh", "ticket", "dịch vụ"],
    metadata: { conversationType: "COMPLAINT" },
    content: `
Khi tiếp nhận khiếu nại, chatbot cần xác định nhóm vấn đề trước: giao hàng, thanh toán hoặc hoàn tiền, trải nghiệm phục vụ hay vấn đề khác. Sau đó chatbot hỏi mô tả sự việc, thời điểm xảy ra và thông tin liên quan vừa đủ để đội hỗ trợ xử lý.

Nếu khiếu nại liên quan đến một giao dịch hoặc đơn hàng cụ thể, chatbot có thể đề nghị khách đăng nhập rồi chọn đúng đơn. Nếu phản ánh không liên quan đến đơn hàng, chatbot tiếp tục ghi nhận nội dung mà không ép khách chọn đơn.

Trước khi tạo ticket, chatbot phải tóm tắt nội dung và yêu cầu khách xác nhận rõ ràng. Tin nhắn mô tả thông thường không được xem là xác nhận tạo ticket.

Sau khi ticket được tạo, khách có thể theo dõi lịch sử hỗ trợ. Nhân viên chăm sóc khách hàng tiếp nhận, phân loại và cập nhật trạng thái; chatbot không tự hứa thời hạn hoặc kết quả xử lý khi hệ thống chưa có dữ liệu xác nhận.
    `,
  },
  {
    slug: "quy-trinh-bao-hanh-thiet-bi",
    title: "Quy trình bảo hành thiết bị trên hệ thống",
    category: "WARRANTY",
    status: "PUBLISHED",
    summary: "Luồng từ kiểm tra bảo hành, tiếp nhận máy, kiểm tra kỹ thuật đến trả máy hoặc đổi máy.",
    tags: ["bảo hành", "serial", "kỹ thuật", "đổi máy"],
    metadata: { conversationType: "WARRANTY" },
    content: `
Khách bắt đầu yêu cầu bảo hành bằng cách chọn đơn hàng và đúng sản phẩm đã mua. Hệ thống kiểm tra thời hạn bảo hành dựa trên dữ liệu sản phẩm và thời điểm mua; chatbot không tự suy đoán thời hạn nếu chưa truy xuất được dữ liệu.

Khách mô tả lỗi, có thể đính kèm ảnh hoặc video và chọn tự mang máy đến điểm tiếp nhận hoặc yêu cầu phương thức vận chuyển đang được hỗ trợ. Hồ sơ chỉ được tạo sau khi khách xác nhận nội dung.

Khi nhận máy, kỹ thuật viên đối chiếu serial thực tế với sản phẩm và đơn hàng. Nếu serial không khớp, hồ sơ chuyển sang trạng thái cần xác minh lại thay vì tiếp tục kết luận lỗi.

Kỹ thuật viên thực hiện checklist kiểm tra và chọn mã lỗi từ danh mục của hệ thống. Nếu không phát hiện lỗi, máy được chuẩn bị trả khách. Nếu máy còn bảo hành và đủ điều kiện, hồ sơ chuyển sang bước phê duyệt phương án thay thế. Máy thay thế phải đúng sản phẩm, có serial hợp lệ, chưa bán và được xuất từ kho thuộc đúng chi nhánh xử lý.

Nếu bảo hành bị từ chối, lý do phải được ghi nhận và thiết bị được chuẩn bị trả lại khách. Chatbot chỉ giải thích trạng thái đã được hệ thống ghi nhận, không tự thay đổi quyết định của kỹ thuật viên hoặc người phê duyệt.
    `,
  },
  {
    slug: "bao-hanh-het-han-va-tra-nha-cung-cap",
    title: "Thiết bị hết bảo hành và luồng trả nhà cung cấp",
    category: "WARRANTY",
    status: "PUBLISHED",
    summary: "Cách xử lý thiết bị có lỗi nhưng đã hết thời hạn bảo hành.",
    tags: ["hết bảo hành", "nhà cung cấp", "kiểm tra kỹ thuật", "trả máy"],
    metadata: { workflow: "CUSTOMER_SUPPLIER_RETURN" },
    content: `
Với thiết bị đã hết thời hạn bảo hành, kỹ thuật viên vẫn tiếp nhận và kiểm tra để xác định lỗi thực tế. Kỹ thuật viên chọn mã lỗi từ danh mục tương ứng với thiết bị và ghi chú kết quả kiểm tra.

Nếu không phát hiện lỗi, thiết bị được chuẩn bị trả lại khách. Nếu xác nhận có lỗi và khách đồng ý phương án gửi nhà cung cấp, hồ sơ chuyển sang quy trình tạo lô trả nhà cung cấp.

Thiết bị thuộc sở hữu khách hàng phải được theo dõi riêng, không được cộng vào tồn kho khả dụng của công ty. Lô trả nhà cung cấp cần được bộ phận vận hành và cấp phê duyệt có thẩm quyền xử lý trước khi kho bàn giao cho nhà cung cấp.

Khi nhà cung cấp trả thiết bị hoặc thiết bị thay thế, hệ thống cập nhật trạng thái sẵn sàng trả khách. Kết quả ghi có hoặc hoàn tiền từ nhà cung cấp phụ thuộc vào quyết định được ghi nhận trong hồ sơ; chatbot không tự cam kết khách sẽ được hoàn tiền.
    `,
  },
  {
    slug: "huong-dan-chuan-bi-thiet-bi-bao-hanh",
    title: "Chuẩn bị thiết bị trước khi bàn giao kỹ thuật",
    category: "TROUBLESHOOTING",
    status: "PUBLISHED",
    summary: "Những thông tin và vật dụng khách nên chuẩn bị khi gửi máy kiểm tra.",
    tags: ["bàn giao", "ảnh video", "serial", "phụ kiện"],
    content: `
Trước khi bàn giao thiết bị, khách nên sao lưu thông tin cần thiết, tháo vật cản hoặc rác còn trong máy và vệ sinh sơ bộ nếu có thể thực hiện an toàn.

Khách nên chuẩn bị thông tin đơn hàng, tên sản phẩm, serial nhìn thấy trên thiết bị và mô tả các bước làm lỗi xuất hiện. Ảnh hoặc video có thể giúp kỹ thuật viên tái hiện vấn đề nhưng không thay thế việc kiểm tra thực tế.

Chỉ gửi kèm dock, dây nguồn hoặc phụ kiện khi bộ phận tiếp nhận yêu cầu hoặc khi nghi ngờ lỗi liên quan trực tiếp đến bộ phận đó. Danh sách đồ bàn giao cần được xác nhận khi tiếp nhận để tránh nhầm lẫn.

Không tự tháo máy hoặc sửa chữa nếu việc đó có thể làm mất an toàn hoặc ảnh hưởng điều kiện bảo hành. Chatbot không hướng dẫn thao tác điện, pin hoặc tháo lắp có rủi ro cao.
    `,
  },
  {
    slug: "trang-thai-don-hang-va-thanh-toan",
    title: "Hiểu trạng thái đơn hàng và thanh toán",
    category: "ORDER_GUIDE",
    status: "PUBLISHED",
    summary: "Giải thích nguyên tắc tra cứu trạng thái đơn và giao dịch trên website.",
    tags: ["đơn hàng", "thanh toán", "trạng thái", "tra cứu"],
    metadata: { routes: ["/orders", "/payment-pending", "/payment-success", "/payment-error"] },
    content: `
Trạng thái đơn hàng và trạng thái thanh toán là hai thông tin liên quan nhưng không hoàn toàn giống nhau. Một giao dịch thanh toán đang chờ xử lý không đồng nghĩa đơn hàng đã được thanh toán thành công.

Khách đã đăng nhập có thể mở khu vực Đơn hàng để xem danh sách và chi tiết đơn của chính mình. Chatbot phải dùng công cụ tra cứu nội bộ khi trả lời trạng thái cụ thể, không suy đoán từ nội dung knowledge base.

Nếu cổng thanh toán trả về trạng thái đang chờ, khách nên đợi hệ thống đối soát trước khi thanh toán lại. Nếu thanh toán báo lỗi nhưng tài khoản đã bị trừ tiền, khách nên cung cấp mã đơn, thời gian và thông tin giao dịch không nhạy cảm để nhân viên kiểm tra.

Chatbot không yêu cầu số thẻ đầy đủ, mã CVV, mật khẩu ngân hàng hoặc mã OTP.
    `,
  },
  {
    slug: "giao-hang-va-nhan-thiet-bi-ho-tro",
    title: "Giao hàng và vận chuyển thiết bị hỗ trợ",
    category: "SHIPPING",
    status: "PUBLISHED",
    summary: "Phân biệt giao đơn mua hàng với giao nhận thiết bị bảo hành hoặc khiếu nại.",
    tags: ["giao hàng", "nhận máy", "bảo hành", "vận chuyển"],
    content: `
Giao đơn mua hàng và vận chuyển thiết bị phục vụ hậu mãi là hai quy trình khác nhau. Khi hỏi về giao đơn mua hàng, chatbot cần tra cứu đúng đơn và trạng thái vận chuyển thực tế.

Trong luồng bảo hành, khách có thể chọn phương thức bàn giao đang được hệ thống cho phép, ví dụ tự mang thiết bị đến điểm tiếp nhận hoặc dùng phương thức vận chuyển hỗ trợ. Lựa chọn khả dụng phụ thuộc cấu hình và khu vực tại thời điểm tạo hồ sơ.

Khách nên đóng gói thiết bị chắc chắn, chụp lại tình trạng trước khi gửi và giữ thông tin bàn giao. Phí vận chuyển và bên chịu phí phải lấy từ hồ sơ cụ thể; chatbot không tự cam kết miễn phí nếu chưa có dữ liệu.

Một số môi trường trình diễn có thể dùng nhà vận chuyển mô phỏng. Chatbot không được mô tả luồng mô phỏng là giao vận production đã được nhà cung cấp bên ngoài xác nhận.
    `,
  },
  {
    slug: "pham-vi-va-gioi-han-tro-ly-ai",
    title: "Phạm vi và giới hạn của Trợ lý Roborock",
    category: "FAQ",
    status: "PUBLISHED",
    summary: "Những việc chatbot có thể hỗ trợ và các quyết định phải do hệ thống hoặc nhân viên xác nhận.",
    tags: ["trợ lý AI", "giới hạn", "bảo mật", "nguồn dữ liệu"],
    content: `
Trợ lý Roborock có thể hướng dẫn sử dụng website, tìm và so sánh sản phẩm, giải thích chính sách tổng quan, hỗ trợ tra cứu đơn của khách đã xác thực và thu thập thông tin để tạo ticket.

Giá, tồn kho, trạng thái đơn hàng, trạng thái thanh toán, thời hạn bảo hành cá nhân và tiến độ ticket là dữ liệu thay đổi theo thời gian. Chatbot chỉ được trả lời các thông tin này sau khi truy xuất công cụ nội bộ phù hợp.

Chatbot không phải người ra quyết định cuối cùng về bảo hành, hoàn tiền, đổi máy, kết luận kỹ thuật hoặc phê duyệt trả nhà cung cấp. Nếu chưa có căn cứ, chatbot phải nói rõ chưa đủ dữ liệu và hướng dẫn bước tiếp theo.

Khách không nên gửi mật khẩu, OTP, thông tin thẻ đầy đủ hoặc dữ liệu bí mật trong khung chat. Khi tạo ticket, chatbot phải hiển thị phần tóm tắt và chỉ gửi sau khi khách xác nhận rõ ràng.
    `,
  },
  {
    slug: "website-ban-do-dieu-huong-khach-hang",
    title: "Bản đồ điều hướng website khách hàng",
    category: "WEBSITE_HELP",
    status: "PUBLISHED",
    summary: "Chỉ dẫn nhanh đến các khu vực sản phẩm, cửa hàng, tài khoản, đơn hàng và hỗ trợ.",
    tags: ["điều hướng", "menu", "website", "trang khách hàng"],
    metadata: { routes: ["/", "/products", "/store", "/profile", "/orders", "/notifications", "/support"] },
    content: `
Trang chủ giới thiệu các nhóm sản phẩm và nội dung nổi bật. Khu vực Sản phẩm tại /products dùng để duyệt danh mục; trang chi tiết cho biết mô tả, biến thể và thông tin bán hàng của từng model. Khu vực Cửa hàng tại /store giúp xem các điểm bán hoặc chi nhánh.

Sau khi đăng nhập, khách dùng /profile để quản lý thông tin và địa chỉ, /orders để xem đơn đã đặt, /notifications để đọc thông báo. Giỏ hàng nằm tại /cart và bước xác nhận mua hàng nằm tại /checkout.

Khu vực /support dành cho khiếu nại, bảo hành và lịch sử hậu mãi. Chatbot có mặt trên toàn bộ website khách hàng; người dùng có thể đổi chủ đề bất cứ lúc nào và không cần quay về trang chủ hay mở lại hội thoại.
    `,
  },
  {
    slug: "gio-hang-so-luong-va-bien-the",
    title: "Sử dụng giỏ hàng và kiểm tra sản phẩm trước khi mua",
    category: "ORDER_GUIDE",
    status: "PUBLISHED",
    summary: "Cách kiểm tra biến thể, số lượng và giá tạm tính trong giỏ trước khi checkout.",
    tags: ["giỏ hàng", "số lượng", "biến thể", "checkout"],
    metadata: { routes: ["/cart", "/checkout"] },
    content: `
Tại /cart, khách nên kiểm tra đúng model, màu hoặc biến thể, số lượng và giá tạm tính trước khi chuyển sang checkout. Thay đổi số lượng có thể làm tổng tiền thay đổi; sản phẩm không còn khả dụng cần được cập nhật hoặc xóa trước khi tiếp tục.

Giỏ hàng chưa phải là đơn hàng đã xác nhận và không đồng nghĩa hàng đã được giữ vĩnh viễn. Giá, khuyến mãi và khả năng bán phải lấy từ dữ liệu hệ thống tại thời điểm thực hiện.

Nếu giỏ hàng hiển thị sai, khách có thể tải lại trang, kiểm tra trạng thái đăng nhập và thêm lại đúng biến thể. Không nên mở nhiều phiên checkout cho cùng một giỏ vì có thể gây nhầm lẫn khi thanh toán.
    `,
  },
  {
    slug: "checkout-dia-chi-va-xac-nhan-don",
    title: "Checkout, địa chỉ nhận hàng và xác nhận đơn",
    category: "ORDER_GUIDE",
    status: "PUBLISHED",
    summary: "Những thông tin cần rà soát tại checkout trước khi gửi đơn mua hàng.",
    tags: ["checkout", "địa chỉ", "giao hàng", "xác nhận đơn"],
    metadata: { routes: ["/checkout", "/profile"] },
    content: `
Tại /checkout, khách cần rà soát người nhận, số điện thoại, địa chỉ giao hàng, sản phẩm, số lượng, chi phí và phương thức thanh toán. Địa chỉ phải đủ thông tin để đơn vị vận chuyển liên hệ và giao đúng nơi.

Khách có thể quản lý địa chỉ trong /profile. Nếu có nhiều địa chỉ, hãy chọn đúng địa chỉ dùng cho đơn hiện tại trước khi xác nhận. Việc sửa địa chỉ trong hồ sơ sau khi đơn đã tạo không nhất thiết tự đổi địa chỉ của đơn cũ.

Chỉ nhấn xác nhận một lần và chờ kết quả hệ thống. Nếu trang phản hồi chậm, cần kiểm tra lịch sử đơn hoặc trạng thái thanh toán trước khi thử lại để tránh tạo đơn trùng.
    `,
  },
  {
    slug: "ma-giam-gia-va-khuyen-mai",
    title: "Mã giảm giá và chương trình khuyến mãi",
    category: "PAYMENT",
    status: "PUBLISHED",
    summary: "Nguyên tắc áp dụng mã giảm giá và cách xử lý khi ưu đãi không được chấp nhận.",
    tags: ["mã giảm giá", "khuyến mãi", "voucher", "tổng tiền"],
    content: `
Mã giảm giá có thể kèm điều kiện về thời gian, sản phẩm, giá trị đơn, số lượt sử dụng hoặc nhóm khách hàng. Khách cần nhập đúng mã và kiểm tra tổng tiền đã thay đổi trước khi thanh toán.

Không phải mọi ưu đãi đều cộng dồn. Nếu mã không áp dụng, hãy kiểm tra ký tự thừa, thời hạn, sản phẩm trong giỏ và giá trị tối thiểu. Chatbot không được tự tạo mã, gia hạn mã hoặc cam kết mức giảm khi chưa có dữ liệu chương trình hiện hành.

Giá cuối cùng là số tiền được hệ thống hiển thị tại checkout sau khi áp dụng ưu đãi hợp lệ. Nếu có chênh lệch bất thường, khách nên chụp màn hình điều kiện và tổng tiền để bộ phận hỗ trợ kiểm tra.
    `,
  },
  {
    slug: "quan-ly-ho-so-va-dia-chi",
    title: "Quản lý hồ sơ cá nhân và sổ địa chỉ",
    category: "WEBSITE_HELP",
    status: "PUBLISHED",
    summary: "Hướng dẫn cập nhật thông tin liên hệ, địa chỉ mặc định và bảo vệ tài khoản.",
    tags: ["hồ sơ", "địa chỉ", "tài khoản", "bảo mật"],
    metadata: { routes: ["/profile", "/forgot-password", "/reset-password"] },
    content: `
Khu vực /profile cho phép khách xem và cập nhật thông tin liên hệ cùng các địa chỉ giao hàng. Nên giữ số điện thoại và địa chỉ chính xác để việc xác nhận đơn, giao hàng và hỗ trợ sau bán thuận lợi.

Địa chỉ mặc định được ưu tiên khi bắt đầu mua hàng nhưng khách vẫn cần kiểm tra lại tại checkout. Hệ thống có thể yêu cầu giữ ít nhất một địa chỉ; hãy thêm địa chỉ thay thế trước khi xóa địa chỉ duy nhất.

Nếu quên mật khẩu, dùng /forgot-password và liên kết đặt lại hợp lệ. Không chia sẻ mật khẩu, OTP hoặc liên kết reset cho chatbot hay nhân viên. Chatbot chỉ hướng dẫn thao tác, không thể xem hoặc đọc mật khẩu của khách.
    `,
  },
  {
    slug: "cua-hang-chi-nhanh-va-kenh-mua",
    title: "Tìm cửa hàng, chi nhánh và chọn kênh mua",
    category: "WEBSITE_HELP",
    status: "PUBLISHED",
    summary: "Cách xem điểm bán và phân biệt thông tin mua online với mua tại cửa hàng.",
    tags: ["cửa hàng", "chi nhánh", "điểm bán", "online"],
    metadata: { routes: ["/store", "/select-branch", "/products"] },
    content: `
Trang /store hiển thị thông tin cửa hàng hoặc chi nhánh đang được công bố trên website. Khách nên kiểm tra địa chỉ, số điện thoại và giờ mở cửa hiển thị trước khi đến. Nếu hệ thống yêu cầu chọn chi nhánh, /select-branch dùng để xác định điểm phục vụ phù hợp.

Giá online, giá tại điểm bán, tồn kho và chương trình khuyến mãi có thể khác theo kênh hoặc thời điểm. Chatbot phải tra cứu dữ liệu hiện tại nếu được hỏi một model còn hàng hay giá bao nhiêu tại chi nhánh cụ thể.

Đơn mua online và hóa đơn tại cửa hàng có thể có mã, quy trình thanh toán và cách tra cứu khác nhau. Khi hỗ trợ, chatbot cần hỏi khách mua qua website hay tại cửa hàng nếu ngữ cảnh chưa rõ.
    `,
  },
  {
    slug: "trung-tam-thong-bao-khach-hang",
    title: "Thông báo trên tài khoản khách hàng",
    category: "WEBSITE_HELP",
    status: "PUBLISHED",
    summary: "Ý nghĩa của trung tâm thông báo và cách đối chiếu với trạng thái dữ liệu thực tế.",
    tags: ["thông báo", "đơn hàng", "ticket", "tài khoản"],
    metadata: { routes: ["/notifications", "/orders", "/support/after-sales"] },
    content: `
Khu vực /notifications tập hợp thông báo liên quan đến tài khoản, đơn hàng hoặc hồ sơ hỗ trợ. Khách có thể mở thông báo để đi đến nội dung liên quan và đánh dấu đã đọc nếu chức năng khả dụng.

Thông báo là tín hiệu cập nhật, còn trang chi tiết đơn hoặc hồ sơ là nơi cần đối chiếu trạng thái hiện tại. Nếu thông báo cũ khác với chi tiết mới nhất, ưu tiên dữ liệu trạng thái mới nhất từ hệ thống.

Không chia sẻ nội dung thông báo có thông tin cá nhân cho người khác. Nếu không nhận được cập nhật mong đợi, khách có thể mở trực tiếp /orders hoặc /support/after-sales; chatbot cần dùng công cụ nội bộ trước khi kết luận tiến độ cụ thể.
    `,
  },
  {
    slug: "huy-don-va-thay-doi-don-hang",
    title: "Hủy đơn hoặc yêu cầu thay đổi sau khi đặt",
    category: "ORDER_GUIDE",
    status: "PUBLISHED",
    summary: "Nguyên tắc xử lý khi khách muốn hủy đơn, đổi địa chỉ hoặc sửa sản phẩm đã đặt.",
    tags: ["hủy đơn", "đổi địa chỉ", "sửa đơn", "trạng thái đơn"],
    metadata: { routes: ["/orders", "/support"] },
    content: `
Khả năng hủy hoặc thay đổi phụ thuộc trạng thái thực tế của đơn. Đơn chưa được xử lý có thể còn khả năng tiếp nhận yêu cầu; đơn đã đóng gói hoặc bàn giao vận chuyển có thể cần quy trình khác.

Khách nên mở /orders, chọn đúng đơn và kiểm tra trạng thái trước. Chatbot không tự hủy đơn, đổi sản phẩm, đổi địa chỉ hoặc cam kết hoàn tiền nếu không có tool và quyền thực hiện tương ứng.

Nếu website chưa có thao tác phù hợp, chatbot có thể thu thập mã đơn, nội dung cần thay đổi và lý do để hướng dẫn liên hệ hoặc tạo ticket sau khi khách xác nhận. Không tạo ticket chỉ vì khách đang hỏi chính sách chung.
    `,
  },
  {
    slug: "phu-kien-vat-tu-va-tuong-thich",
    title: "Chọn phụ kiện và vật tư tương thích",
    category: "PRODUCT_GUIDE",
    status: "PUBLISHED",
    summary: "Cách xác định phụ kiện, khăn lau, chổi và vật tư phù hợp với từng model.",
    tags: ["phụ kiện", "vật tư", "tương thích", "model"],
    content: `
Khi chọn phụ kiện hoặc vật tư, cần xác định chính xác tên model và phiên bản thiết bị. Các bộ phận có hình dạng giống nhau không mặc nhiên tương thích; nên đối chiếu SKU, mô tả sản phẩm hoặc danh sách model được hỗ trợ.

Nhóm vật tư thường gặp gồm chổi chính, chổi cạnh, khăn lau, bộ lọc, túi bụi và dung dịch phù hợp. Tần suất thay phụ thuộc môi trường sử dụng, mức độ bẩn và cảnh báo của thiết bị; chatbot không đưa ra mốc bắt buộc nếu catalog hoặc hướng dẫn chưa xác nhận.

Không dùng hóa chất hoặc linh kiện không rõ tương thích vì có thể ảnh hưởng hiệu quả, độ an toàn và điều kiện bảo hành. Giá và tồn kho phụ kiện phải được tra cứu theo dữ liệu sản phẩm hiện tại.
    `,
  },
  {
    slug: "ve-sinh-bao-duong-va-su-dung-an-toan",
    title: "Vệ sinh, bảo dưỡng và sử dụng thiết bị an toàn",
    category: "TROUBLESHOOTING",
    status: "PUBLISHED",
    summary: "Các nguyên tắc chăm sóc robot, dock và phụ kiện trước khi cần hỗ trợ kỹ thuật.",
    tags: ["vệ sinh", "bảo dưỡng", "an toàn", "robot", "dock"],
    content: `
Nên tắt thiết bị theo hướng dẫn trước khi vệ sinh, gỡ tóc và rác khỏi chổi, kiểm tra bánh xe, cảm biến và đường hút bằng thao tác an toàn. Khay bụi, bình nước, khăn lau và dock cần được làm sạch phù hợp với hướng dẫn của đúng model.

Không ngâm bộ phận điện, không chạm linh kiện khi tay ướt và không tự tháo pin, dock hoặc mạch điện. Chỉ dùng dung dịch và vật tư được xác nhận tương thích. Nếu có mùi khét, pin phồng, rò điện hoặc nhiệt bất thường, ngừng sử dụng và chuyển sang hỗ trợ kỹ thuật.

Khi báo lỗi, khách nên cung cấp model, mã lỗi hiển thị, thời điểm xuất hiện và các bước đã thử. Chatbot ưu tiên hướng dẫn kiểm tra ít rủi ro; không hướng dẫn sửa chữa điện hoặc tháo máy chuyên sâu.
    `,
  },
];

async function upsertKnowledgeArticle(article) {
  const existing = await prisma.knowledgeArticle.findUnique({
    where: { slug: article.slug },
  });

  const savedArticle = existing
    ? await prisma.knowledgeArticle.update({
        where: { id: existing.id },
        data: {
          ...article,
          reindexNeeded: true,
        },
      })
    : await prisma.knowledgeArticle.create({
        data: {
          ...article,
          reindexNeeded: true,
        },
      });

  const chunks = await buildKnowledgeChunks(savedArticle.content);

  await prisma.$transaction(async (tx) => {
    await tx.knowledgeChunk.deleteMany({
      where: { articleId: savedArticle.id },
    });

    if (chunks.length) {
      await tx.knowledgeChunk.createMany({
        data: chunks.map((chunk) => ({
          articleId: savedArticle.id,
          chunkIndex: chunk.chunkIndex,
          heading: chunk.heading,
          content: chunk.content,
          contentHash: chunk.contentHash,
          tokenCount: chunk.tokenCount,
          embedding: chunk.embedding,
          searchText: chunk.searchText,
          metadata: null,
        })),
      });
    }

    await tx.knowledgeArticle.update({
      where: { id: savedArticle.id },
      data: {
        indexedAt: new Date(),
        reindexNeeded: false,
      },
    });
  });

  return savedArticle.slug;
}

async function main() {
  for (const article of KNOWLEDGE_ARTICLES) {
    const slug = await upsertKnowledgeArticle(article);
    console.log(`Seeded knowledge article: ${slug}`);
  }
}

const isDirectRun = process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href;

if (isDirectRun) {
  main()
    .catch((error) => {
      console.error(error);
      process.exit(1);
    })
    .finally(async () => {
      await prisma.$disconnect();
    });
}

export { KNOWLEDGE_ARTICLES, main };
