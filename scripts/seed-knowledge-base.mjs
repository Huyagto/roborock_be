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
