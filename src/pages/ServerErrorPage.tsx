import { Button, Heading, Stack, Text } from "@chakra-ui/react";

/** 라우트 렌더링 중 오류가 났을 때의 화면(errorElement). 네트워크 실패는 각 화면에서 알린다. */
export function ServerErrorPage() {
	return (
		<Stack sx={{ height: "100vh", alignItems: "center", justifyContent: "center" }}>
			<Heading>This Page Is Invalid</Heading>
			<Text>페이지가 망가졌습니다. 개발자에게 문의 바랍니다.</Text>
			<Button variant="link" onClick={() => window.location.reload()}>
				재시도
			</Button>
		</Stack>
	);
}
