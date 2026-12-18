// 필터 버튼: 누른 분류의 카드만 보이게 하고 건수를 바꾼다.
// HTML은 버튼과 카드(data-cat), CSS는 숨김(.hidden)과 선택(.active) 모양을 맡고,
// JavaScript는 '버튼을 눌렀을 때' 그 클래스를 붙이고 떼는 일만 한다.

const buttons = document.querySelectorAll(".filters button");
const cards = document.querySelectorAll("#notice-list .card");
const count = document.querySelector("#count");

function showCategory(cat) {
  let visible = 0;

  cards.forEach((card) => {
    const match = cat === "전체" || card.dataset.cat === cat;
    card.classList.toggle("hidden", !match);
    if (match) visible += 1;
  });

  buttons.forEach((button) => {
    const selected = button.dataset.cat === cat;
    button.classList.toggle("active", selected);
    button.setAttribute("aria-pressed", selected); // 화면 낭독기에도 선택 상태 전달
  });

  count.textContent = cat === "전체" ? `공지 ${visible}건` : `${cat} 공지 ${visible}건`;
}

buttons.forEach((button) => {
  button.addEventListener("click", () => showCategory(button.dataset.cat));
});

showCategory("전체"); // 처음에는 전체 보기, 건수도 실제 카드 수로 맞춘다
